// Sends one test message and one test error to Sentry:  npm run sentry-test
// (inside the container: docker compose exec backend npm run sentry-test)
require('dotenv').config();
const observability = require('../src/config/observability');

observability.init();
observability.sendTest()
  .then(({ message, error }) => {
    console.log(`sent: message ${message}, error ${error}`);
    process.exit(0);
  })
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
