export default {
  testEnvironment: 'node',
  transform: {},
  testTimeout: 30000,
  // Stryker's copy of the tree, left behind when a mutation run is stopped.
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/.stryker-tmp/'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js'],
  // Floor about two points below the measured coverage (2026-12-26,
  // `npm run test:coverage`: statements 89.2, branches 86.8, functions 88.5,
  // lines 89.9), so CI catches a drop. Raise it when coverage rises.
  coverageThreshold: {
    global: {
      branches: 85,
      functions: 87,
      lines: 87,
      statements: 87
    }
  }
};
