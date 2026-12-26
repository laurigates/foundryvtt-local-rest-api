# Development

Building, testing and supporting the project.

## Development

### Project Structure
```
foundryvtt-local-rest-api/
├── module.json                 # FoundryVTT module manifest
├── scripts/
│   ├── rest-api.js             # Module initialization
│   ├── socket-handler.js       # Socket.io message handler
│   ├── auth.js                 # Authentication system
│   └── routes/                 # API endpoint handlers
│       ├── actors.js           # Actor data access
│       ├── items.js            # Item data access
│       ├── dice.js             # Dice rolling
│       ├── scenes.js           # Scene data access
│       ├── world.js            # World information
│       └── diagnostics.js      # System diagnostics
├── bridge-server/              # Node.js REST API server
│   ├── server.js               # Entry point (server: lib/bridge-server.js)
│   ├── lib/
│   │   ├── socket-client.js    # Socket.io client
│   │   └── auth.js             # Request authentication
│   ├── routes/                 # HTTP route handlers
│   │   ├── actors.js           # Actor endpoints
│   │   ├── items.js            # Item endpoints
│   │   ├── dice.js             # Dice endpoints
│   │   ├── scenes.js           # Scene endpoints
│   │   ├── world.js            # World endpoints
│   │   └── diagnostics.js      # Diagnostic endpoints
│   └── package.json            # Node.js dependencies
└── lang/
    └── en.json                 # Localization
```

### Key Features

**Security First**:
- Constant-time API key comparison prevents timing attacks
- No sensitive data exposure in error messages
- Request logging for security monitoring

**Performance Optimized**:
- Efficient data queries using FoundryVTT's native collections
- Minimal data transformation overhead
- Real-time WebSocket communication between components

**Extensible Design**:
- Modular route handlers for easy expansion
- Consistent response format across all endpoints
- Standard HTTP server allows integration with any REST client

### Two npm Lockfiles

The module and the bridge server each have their own `package.json` and
`package-lock.json`, on purpose (#38). The bridge image builds from
`bridge-server/` alone, and advisories in the bridge's runtime dependencies stay
separate from the module's, which are development only. npm workspaces would
give one lockfile, but the Dockerfile and the CI jobs would need the repository
root. Install both with `just install`.

## Testing

The project includes comprehensive test coverage with 287+ tests across unit, integration, contract, and E2E categories.

### Running Tests

**Module Tests:**
```bash
# Run all module tests
npm test

# Run with coverage report
npm run test:coverage

# Watch mode for development
npm run test:watch
```

**Bridge Server Tests:**
```bash
cd bridge-server

# Run all tests
npm test

# Coverage report
npm run test:coverage

# Integration tests only
npm run test:integration

# E2E tests only
npm run test:e2e

# Specific test suite
npm test -- --testNamePattern="AuthManager"
```

**Run All Tests:**
```bash
# From module root directory
npm run test:all
```

### Test Coverage

- **Unit Tests**: Authentication, socket handling, message routing
- **Integration Tests**: Real socket.io communication between components
- **Contract Tests**: Message format validation and API contracts
- **E2E Tests**: Complete HTTP → Socket → Response flow, against a mock FoundryVTT. CI never runs a real one; check live behaviour by hand on the harness
- **Security Tests**: Timing attack prevention, authentication validation

`npm run test:coverage` fails below the floors in each `jest.config.js`.

### Mutation Tests

Coverage counts lines that ran, not lines that were checked.
[Stryker](https://stryker-mutator.io) changes the code in small ways and reports
each change no test noticed:

```bash
npm run test:mutation                                   # module, from the root
npm run test:mutation -- --mutate scripts/auth.js       # one file
cd bridge-server && npm run test:mutation               # bridge
```

The report is `reports/mutation/mutation.html`. CI runs both weekly
(`mutation.yml`) and fails below the `break` score in each `stryker.config.json`.

## Support

- **Issues**: [GitHub Issues](https://github.com/laurigates/foundryvtt-local-rest-api/issues)
- **Documentation**: Complete guides in documentation files
- **Community**: FoundryVTT Discord #module-development

---

**Built with privacy and security in mind. Your game data stays where it belongs - with you.** 🔒
