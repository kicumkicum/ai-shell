export default {
  default: {
    paths: ['features/**/*.feature'],
    require: ['features/step_definitions/**/*.js'],
    format: ['progress-bar', 'json:reports/cucumber-report.json'],
    publishQuiet: true
  }
};
