import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from 'chai';

Given('система инициализирована', function () {
  // Простая проверка инициализации
  this.systemInitialized = true;
  expect(this.systemInitialized).to.be.true;
});

When('выполняется простой тест', function () {
  // Выполнение простого теста
  this.testResult = true;
  expect(this.testResult).to.be.true;
});

Then('тест должен пройти успешно', function () {
  // Проверка результата
  expect(this.systemInitialized).to.be.true;
  expect(this.testResult).to.be.true;
});
