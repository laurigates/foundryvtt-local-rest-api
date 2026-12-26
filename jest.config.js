export default {
  testEnvironment: 'jsdom',
  transform: {
    // The preset is here, not in babel.config.js: Stryker's own Babel would
    // read that file, and it is too new for this preset.
    '^.+\\.js$': [
      'babel-jest',
      { presets: [['@babel/preset-env', { targets: { node: 'current' } }]] }
    ]
  },
  moduleFileExtensions: ['js'],
  transformIgnorePatterns: [],
  testMatch: ['**/tests/**/*.test.js', '**/__tests__/**/*.js'],
  // bridge-server has its own Node-environment Jest config (npm test in bridge-server/)
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/bridge-server/', '<rootDir>/.stryker-tmp/'],
  collectCoverageFrom: [
    'scripts/**/*.js',
    '!scripts/build.js',
    '!**/node_modules/**',
    '!**/tests/**'
  ],
  // Floor about two points below the measured coverage (2026-12-25,
  // `npm run test:coverage`: statements 93.3, branches 94.7, functions 94.5,
  // lines 93.7), so CI catches a drop. Raise it when coverage rises.
  coverageThreshold: {
    global: {
      branches: 92,
      functions: 92,
      lines: 91,
      statements: 91
    }
  },
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js'],
  testTimeout: 10000,
  verbose: true,
  testEnvironmentOptions: {
    url: 'http://localhost'
  }
};
