const app = require('./app');
const config = require('./config');
const seedAdmin = require('./seedAdmin');

seedAdmin()
  .catch((e) => console.error('Admin seed failed:', e))
  .finally(() => {
    app.listen(config.port, '0.0.0.0', () => {
      console.log(`TaskFlow API: http://localhost:${config.port}  (docs: /api/docs)`);
    });
  });
