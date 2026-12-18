// Stand-in for the firebase-admin types when the app (not the server) is typechecked.
// The browser build imports the shared engine from server/src/, whose files use
// `import type * as admin from 'firebase-admin'`. That package lives only in
// server/node_modules, which the Cloudflare build never installs, so tsconfig.json
// points the module name here. The server's own `tsc` still checks the real types.
export declare namespace database {
  type Database = any;
  type Reference = any;
}
