const expoPreset = require('jest-expo/jest-preset');

module.exports = {
  preset: 'jest-expo',
  testMatch: ['**/?(*.)+(test|spec).[jt]s?(x)'],
  // @sentry/core ships ESM that Jest has to compile.
  transformIgnorePatterns: expoPreset.transformIgnorePatterns.map((pattern) =>
    pattern.replace('@sentry/react-native', '@sentry'),
  ),
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
};
