const { createApp } = require('./dist/app');

const app = createApp();

const PORT = 3000;

app.listen(PORT, () => {
  console.log(`🚀 Test server listening on port ${PORT}`);
  console.log(`✅ Health check: http://localhost:${PORT}/health`);
  console.log(`✅ Chat endpoint: http://localhost:${PORT}/api/v1/chat/history`);
});
