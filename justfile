set shell := ["bash", "-euo", "pipefail", "-c"]

# List recipes
default:
    @just --list

# Install module and bridge-server dependencies
[group('project')]
install:
    npm ci
    cd bridge-server && npm ci

# Run module tests
[group('test')]
test:
    npm test

# Run bridge-server tests
[group('test')]
test-bridge:
    cd bridge-server && npm test

# Run every test suite
[group('test')]
test-all: test test-bridge

# Run module tests with coverage
[group('test')]
coverage:
    npm run test:coverage

# Mutation tests of the module (all of scripts/, or e.g. `just mutation --mutate scripts/auth.js`)
mutation *args:
    npm run test:mutation -- {{ args }}

# Mutation tests of the bridge server
mutation-bridge *args:
    cd bridge-server && npm run test:mutation -- {{ args }}

# Lint module, bridge server and module tests
[group('check')]
lint:
    npx eslint scripts bridge-server tests
    npm run format:check

# Format JavaScript with Biome
[group('check')]
format:
    npm run format

# Scan module and bridge server for unused files, exports and dependencies
[group('check')]
knip:
    npx knip

# Generate module.json from the template
[group('project')]
build:
    npm run build

# Run the bridge server
[group('project')]
start:
    cd bridge-server && npm start

# Lint and test, as CI does
[group('check')]
check: lint test-all

# Run all pre-commit hooks against the whole tree
[group('check')]
pre-commit:
    pre-commit run --all-files

# Audit dependencies of module and bridge server
[group('check')]
audit:
    npm audit --audit-level=moderate
    cd bridge-server && npm audit --audit-level=moderate

# Remove coverage and the generated module.json; keeps node_modules
[group('project')]
clean:
    rm -rf coverage bridge-server/coverage module.json
