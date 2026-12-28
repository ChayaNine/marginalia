// PM2 process file for a VPS (e.g. Hostinger):  pm2 start deploy/ecosystem.config.cjs
//
// One instance in fork mode, on purpose: SQLite wants a single writer, and the
// rate limiter lives in memory. Scale up by moving to Postgres first (NOTES.md).
module.exports = {
  apps: [
    {
      name: "margidoc",
      cwd: __dirname + "/..",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000",
      exec_mode: "fork",
      instances: 1,
      max_memory_restart: "700M",
      env: {
        NODE_ENV: "production",
      },
      // Everything else (DATABASE_URL, OPENAI_API_KEY, STRIPE_*, APP_URL…) comes from .env,
      // which Next.js loads on start.
      out_file: "logs/out.log",
      error_file: "logs/error.log",
      time: true,
    },
  ],
};
