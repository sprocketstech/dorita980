'use strict';

// Minimal HTTPS client on Node's https module, replacing the deprecated request
// and request-promise packages. Takes the same option names the v1 code used:
// method, uri, headers, body, strictSSL.

const https = require('https');

// Resolves { statusCode, headers, body } for any status code.
function requestFull (options) {
  return new Promise((resolve, reject) => {
    const url = new URL(options.uri);
    const headers = Object.assign({}, options.headers);
    // Send a length rather than chunked encoding, as request did: the robots'
    // embedded web server is old.
    if (options.body) headers['Content-Length'] = Buffer.byteLength(options.body);
    const req = https.request(url, {
      method: options.method || 'GET',
      headers,
      // The robots serve a self-signed certificate (strictSSL: false in request).
      rejectUnauthorized: options.strictSSL !== false,
      timeout: options.timeout || 30000
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({
        statusCode: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString()
      }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Request timed out: ' + options.uri)));
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

// Resolves the body for a 2xx response and rejects otherwise, like request-promise.
function request (options) {
  return requestFull(options).then((res) => {
    if (res.statusCode >= 200 && res.statusCode < 300) return res.body;
    const err = new Error(res.statusCode + ' - ' + res.body);
    err.name = 'StatusCodeError';
    err.statusCode = res.statusCode;
    err.response = res;
    throw err;
  });
}

// request's callback style for the bin/ tools: callback(error, response, body).
// json: true sends a body object as JSON and parses a JSON response; form sends
// URL-encoded fields.
function requestCallback (options, callback) {
  const opts = Object.assign({}, options, { headers: Object.assign({}, options.headers) });
  if (opts.form) {
    opts.body = new URLSearchParams(opts.form).toString();
    opts.headers['Content-Type'] = 'application/x-www-form-urlencoded';
  } else if (opts.json && opts.body !== undefined && typeof opts.body !== 'string') {
    opts.body = JSON.stringify(opts.body);
    opts.headers['Content-Type'] = 'application/json';
  }
  if (opts.json) opts.headers.Accept = 'application/json';

  requestFull(opts).then((res) => {
    if (opts.json) {
      try { res.body = JSON.parse(res.body); } catch (e) {}
    }
    // Outside the promise, so an exception in the callback is not reported as a request error.
    setImmediate(() => callback(null, res, res.body));
  }, (err) => setImmediate(() => callback(err)));
}

module.exports = request;
module.exports.requestFull = requestFull;
module.exports.requestCallback = requestCallback;
