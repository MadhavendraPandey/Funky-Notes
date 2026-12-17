export default {
  workers: 1,
  timeout: 40000,
  use: {
    channel: "msedge",
    baseURL: "http://127.0.0.1:8897",
    viewport: { width: 1440, height: 960 },
  },
  webServer: {
    command: "python browser_host.py",
    url: "http://127.0.0.1:8897",
    timeout: 60000,
  },
};
