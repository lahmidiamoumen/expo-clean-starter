const config = require('./.dependency-cruiser.cjs');
module.exports = {
  ...config, forbidden: config.forbidden.filter(rule => !['no-orphans', 'resolved-imports'].includes(rule.name)),
};
