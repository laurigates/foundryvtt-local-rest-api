# AGENTS.md

A **purely local** REST API solution for FoundryVTT that provides HTTP endpoints for external integrations without relying on third-party relay services. This two-component system enables secure, local-only access to actors, items, scenes, dice rolling, and world data.

## Project Overview

**Type**: FoundryVTT Module + Node.js Bridge Server  
**Purpose**: Local REST API server for FoundryVTT game data  
**License**: MIT  
**Node Version**: >=22.12.0  
**FoundryVTT Compatibility**: v13-v14 (verified on 14.369; see module.json.template)  

## Architecture

This solution consists of two components that work together:

```
┌─────────────────┐    HTTP     ┌─────────────────┐   Socket.io   ┌──────────────────────┐
│ External Client │ ──────────> │ Bridge Server   │ ──────────>   │ FoundryVTT Module    │
│  (Your App)     │ <────────── │   (Node.js)     │ <──────────   │   (Browser JS)       │
└─────────────────┘   REST API   └─────────────────┘   WebSocket   └──────────────────────┘
                                                                              │
                                                                              v
                                                                    ┌──────────────────────┐
                                                                    │ FoundryVTT Game Data │
                                                                    └──────────────────────┘
```

### Project Structure
```
foundryvtt-local-rest-api/
├── module.json              # Generated from template
├── module.json.template     # Source template with placeholders  
├── package.json             # Node.js project metadata
├── scripts/                 # FoundryVTT Module (Browser Context)
│   ├── rest-api.js          # Main module entry point
│   ├── auth.js              # API key authentication system
│   ├── build.js             # Template processing & build logic
│   ├── socket-handler.js    # Socket.io message handler
│   └── routes/              # API endpoint handlers (for socket messages)
│       ├── actors.js        # Actor search & detail (read-only)
│       ├── items.js         # Item search & retrieval
│       ├── dice.js          # Dice rolling API
│       ├── scenes.js        # Scene data access
│       ├── world.js         # World information
│       ├── compendium.js    # Compendium search
│       └── diagnostics.js   # Status & health checks
├── bridge-server/           # Node.js Bridge Server (HTTP Context)
│   ├── server.js            # Entry point: reads .env, starts the server
│   ├── lib/
│   │   ├── socket-client.js # Socket.io client for FoundryVTT communication
│   │   └── auth.js          # Request authentication
│   └── routes/              # HTTP route handlers
│       ├── actors.js        # Actor endpoints
│       ├── items.js         # Item endpoints
│       ├── dice.js          # Dice endpoints
│       ├── scenes.js        # Scene endpoints
│       ├── world.js         # World endpoints
│       └── diagnostics.js   # Diagnostic endpoints
├── lang/
│   └── en.json              # Localization strings
└── templates/
    └── api-config.hbs       # UI configuration template
```

### Key Components

**FoundryVTT Module** (`scripts/`):
- ES6 module initialization and FoundryVTT lifecycle hooks
- API key generation and authentication
- Socket.io server for WebSocket communication with bridge
- Direct access to FoundryVTT game data (actors, items, scenes, etc.)
- Message routing and response handling

**Bridge Server** (`bridge-server/`):
- Express.js HTTP server providing REST endpoints
- Socket.io client connecting to FoundryVTT module
- Request validation and authentication forwarding
- HTTP response formatting and error handling
- Port 3030 (configurable) for external API access

**Why Two Components?** FoundryVTT modules run in browser JavaScript environment, which cannot create HTTP servers directly due to security limitations. The bridge server provides the HTTP interface while the module provides secure access to game data.

## Architecture boundaries (read before changing the API)

These are decisions, not gaps. Each links to the ADR that owns it; read the
ADR before proposing a change, and propose the change as a new ADR first.

- **Two components, by necessity.** Module code runs in a GM's browser and
  cannot serve HTTP; the Node bridge serves HTTP and relays over the
  module's socket event. A GM browser must be connected for anything to
  answer. [ADR-0001](docs/adrs/0001-module-plus-node-bridge.md),
  [ADR-0004](docs/adrs/0004-one-socket-event-one-answering-gm.md).
- **Named operations only, no script execution.** Every request is one
  registered `<category>.<action>` with its own validator and handler. No
  route evaluates caller-supplied JavaScript or macro source, and none will.
  [ADR-0006](docs/adrs/0006-named-operations-only.md).
- **Read-only apart from dice** (a roll may post to chat). Document writes belong to foundryvtt-mcp's
  Socket.IO `modifyDocument` path
  ([foundryvtt-mcp ADR-0011](https://github.com/laurigates/foundryvtt-mcp/blob/main/docs/adrs/0011-dual-mode-transport.md)).
- **The response contract is public API.** `{success, data}` and its field
  names; a change is a major release.
  [ADR-0003](docs/adrs/0003-response-contract.md).
- **`compatibility.verified` names a build the module has run on**, never one
  it was only read against; `minimum`/`maximum` are Foundry generations.
  [ADR-0002](docs/adrs/0002-v14-port-and-verified-compatibility.md).
- **One API key per world, never stored or sent where players can see it.**
  World settings and module socket messages reach every client. The bridge
  signs requests with the key; the module holds only the public half.
  [ADR-0008](docs/adrs/0008-signed-requests-public-verifier.md).
- **This is the canonical companion module for foundryvtt-mcp.** The MCP's
  *REST-only mode* is deprecated; this bridge is not. In the MCP's dual mode
  it supplies prepared values, Foundry's dice engine, compendium search and
  logs alongside Socket.IO. Third-party relays are not a substitute.
- **Node.js only.** The module is browser JavaScript and the bridge is Node;
  do not add another runtime (Python, a native helper) as a dependency.
- **Small pull requests.** One concern per PR: a bug fix, one new named
  operation, or one refactor. Cross-cutting or architectural changes start as
  an issue or an ADR draft before code.

## Development Workflow

### Essential Commands

**Module Development:**
```bash
npm run build                    # Generate module.json from template
npm test                         # Run module tests
```

**Bridge Server Development:**
```bash
cd bridge-server
npm install                      # Install bridge server dependencies  
npm start                        # Start bridge server (production)
npm run dev                      # Start bridge server with file watching
npm test                         # Run bridge server tests
npm run test:coverage            # Run tests with coverage report
```

**Distribution** (what the release workflow runs; writes `module.json` and the zip):
```bash
GITHUB_REPOSITORY=laurigates/foundryvtt-local-rest-api .github/scripts/package-module.sh
```

### Build Process
1. **Module Template Processing**: `scripts/build.js` processes `module.json.template`
   - Replaces `{{MODULE_VERSION}}` with package.json version
   - Replaces `{{GITHUB_REPOSITORY}}` with git remote info
   - Replaces `{{AUTHOR_NAME}}` and `{{AUTHOR_EMAIL}}` with git config
2. **Module Generation**: Creates final `module.json` with resolved values
3. **Bridge Server**: Independent Node.js application with own package.json
4. **Packaging**: `.github/scripts/package-module.sh`, see Release Pipeline

### Release Pipeline
- **Trigger**: merging the release-please PR. release-please keeps that PR up
  to date from the conventional commits on `main`; merging it bumps
  `package.json`, updates `CHANGELOG.md`, tags `vX.Y.Z` and creates the release.
- **Assets**: `.github/workflows/release-please.yml` then runs
  `.github/scripts/package-module.sh` on the tag and attaches `module.json` and
  `foundryvtt-local-rest-api.zip`.
- **The zip is the Foundry module only.** `bridge-server/`, tests and docs stay
  out; the bridge is deployed separately
  ([docs/deployment-production.md](docs/deployment-production.md)).
- Do not edit `CHANGELOG.md`, versions or tags by hand.

## API Endpoints

### Core Endpoints
- **GET** `/api/status` - Health check (no auth required)
- **POST** `/api/dice/roll` - Roll dice with FoundryVTT's system
- **GET** `/api/actors[?query&type&limit]` - Search/retrieve actors
- **GET** `/api/actors/:id` - Get specific actor details
- **GET** `/api/items[?query&type&rarity]` - Search items/equipment
- **GET** `/api/scenes[?query]` - Access scene data
- **GET** `/api/scenes/current` - Get active scene
- **GET** `/api/world` - World info, statistics, combat state

### Authentication
- **Header Method**: `x-api-key: YOUR_API_KEY`
- **Bearer Token**: `Authorization: Bearer YOUR_API_KEY`
- **API Key**: 256-bit random key, generated and shown once in the module's API Configuration window

### Response Format
```javascript
// Success Response
{
  "success": true,
  "data": { /* endpoint-specific data */ }
}

// Error Response  
{
  "success": false,
  "error": "Error Type",
  "message": "Detailed error description"
}
```

## Security & Privacy Features

### Local-First Design
- **100% Local**: No external dependencies or third-party services
- **Privacy**: No data leaves your network
- **Control**: Full ownership of game data
- **Reliability**: No external service dependencies

### Security Measures
- **Cryptographic API Keys**: 256-bit secure random generation
- **Signed Requests**: The bridge signs each request (Ed25519); the module stores only the public key
- **Input Validation**: Comprehensive request validation
- **Error Handling**: No sensitive data exposure in errors
- **Request Logging**: Optional debugging with privacy controls

## Configuration

### Module Settings (World-level)
| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| **Enable REST API** | Boolean | `false` | Turn API server on/off |
| **API Key** | String | _(none)_ | Public half of the key; set from API Configuration |
| **Log API Requests** | Boolean | `false` | Debug request logging |

### Environment Variables (Build-time)
- `GITHUB_USERNAME` - Override git config username
- `GITHUB_REPOSITORY` - Override git remote repository
- `MODULE_VERSION` - Override package.json version
- `AUTHOR_NAME` - Override git config user.name
- `AUTHOR_EMAIL` - Override git config user.email

## Integration Examples

### FoundryVTT MCP Server Integration
foundryvtt-mcp uses the bridge in **dual mode**: Socket.IO to Foundry stays
primary (world data, writes), and the bridge adds what only a browser client
computes. Set the bridge URL and key *alongside* the Socket.IO credentials:
```env
FOUNDRY_URL=http://localhost:30000          # Foundry itself, not the bridge
FOUNDRY_USERNAME=...                        # Socket.IO world user
FOUNDRY_PASSWORD=...
FOUNDRY_REST_URL=http://localhost:3030      # this bridge
FOUNDRY_API_KEY=your_local_api_key_here
```
A key without `FOUNDRY_REST_URL` and credentials selects the MCP's deprecated
REST-only mode. `USE_REST_MODULE` is not read by the MCP.

### JavaScript/Node.js
```javascript
const response = await fetch('http://localhost:3030/api/actors', {
  headers: { 'x-api-key': 'YOUR_API_KEY' }
});
const actors = await response.json();
```

### Python
```python
import requests
response = requests.get(
  'http://localhost:3030/api/actors',
  headers={'x-api-key': 'YOUR_API_KEY'}
)
actors = response.json()
```

## Files & Directories

### Key Files

**FoundryVTT Module:**
- `module.json.template` - Source manifest with build-time placeholders
- `scripts/rest-api.js` - Module entry point and Socket.io server
- `scripts/socket-handler.js` - Socket message routing and response handling
- `scripts/auth.js` - Security and authentication logic
- `scripts/build.js` - Template processing and dynamic value injection
- `lang/en.json` - UI localization strings

**Bridge Server:**
- `bridge-server/server.js` - Entry point; the Express server is `bridge-server/lib/bridge-server.js`
- `bridge-server/lib/socket-client.js` - Socket.io client for FoundryVTT communication
- `bridge-server/lib/auth.js` - HTTP request authentication
- `bridge-server/routes/*.js` - HTTP route handlers

**Build & CI:**
- `.github/workflows/test.yml` - Tests, lint and format checks
- `.github/workflows/release-please.yml` - Release PR, tag and release assets
- `.github/scripts/package-module.sh` - Builds `module.json` and the module zip
- `.github/workflows/container.yml` - Builds, scans and publishes the bridge image to GHCR on release
- `jest.config.js` - Test configuration (both components)

### Generated/Ignored Files
- `module.json` - Generated by build process, not committed
- `*.zip` - Distribution packages
- `node_modules/` - Dependencies (both root and bridge-server)

## Dependencies & Compatibility

### Runtime Dependencies

**FoundryVTT Module:**
- **FoundryVTT**: v13-v14 (`compatibility.verified` is 14.369, the build the module has run on; see ADR-0002)
- **Browser**: Modern ES6+ support with Socket.io
- **No External Libraries**: Pure JavaScript implementation

**Bridge Server:**
- **Node.js**: >=22.12.0 runtime environment
- **Express**: HTTP server framework
- **Socket.io-client**: WebSocket communication with FoundryVTT
- **CORS**: Cross-origin request handling
- **Helmet**: Security headers
- **dotenv**: Environment variable management

### Development Dependencies  
- **Node.js**: >=22.12.0 for development and build process
- **Jest**: Test framework (both components)
- **Supertest**: HTTP endpoint testing
- **Git**: For repository metadata extraction
- **GitHub Actions**: For automated releases and testing

## Development Guidelines

### Code Style
- **ES6 Modules**: Import/export syntax
- **Modern JavaScript**: Async/await, const/let
- **Functional Approach**: Pure functions where possible
- **Error Handling**: Comprehensive try/catch and validation

### Security Practices
- **Secure by Design**: Cryptographic randomness, timing attack prevention
- **Input Validation**: All user inputs validated
- **Error Privacy**: No sensitive data in error responses
- **Least Privilege**: Module permissions scoped appropriately

### Testing Strategy
- **Unit Testing**: Jest tests for both module and bridge server components
- **Integration Testing**: Socket.io communication between components  
- **Contract Testing**: Verify socket message formats and API responses
- **End-to-End Testing**: Full request flow from HTTP to FoundryVTT data
- **Security Testing**: Authentication bypass attempts and timing attacks
- **Load Testing**: Multiple concurrent API requests through bridge server

## Troubleshooting

### Common Issues

**Bridge Server Issues:**
- **Connection Refused (Port 3030)**: Verify bridge server is running (`npm start` in bridge-server/)
- **Socket Connection Failed**: Check FoundryVTT is running and module is active
- **401 Unauthorized**: Verify API key matches between FoundryVTT module and bridge server

**FoundryVTT Module Issues:**
- **Module Not Loading**: Check FoundryVTT compatibility (v13-v14) and enable module
- **Socket Server Not Starting**: Enable "REST API" in module settings
- **Empty Results**: Validate search parameters and world data existence

**Development Issues:**
- **Build Failures**: Ensure Node.js >=22.12 and git repository setup
- **Test Failures**: Install dependencies in both root and bridge-server directories

### Debug Mode

**FoundryVTT Module:**
Enable "Log API Requests" in module settings to see all incoming socket messages in FoundryVTT console.

**Bridge Server:**
```bash
LOG_LEVEL=debug npm start  # Enable verbose logging
```

## Future Development

### Potential Enhancements
- WebSocket support for real-time updates
- Additional read endpoints (journals, chat), each as a named operation (ADR-0006)
- Rate limiting and request throttling
- OpenAPI/Swagger documentation generation
- Multi-language localization expansion

### Architecture Benefits
- **Modular Design**: Easy to add new endpoints in both components independently
- **Standard Protocols**: HTTP + WebSocket enables integration with any REST client
- **Scalable Communication**: Socket.io handles connection management, reconnection, and retries
- **Separation of Concerns**: Browser security context separate from HTTP server responsibilities
- **Flexible Authentication**: Multiple authentication methods (header, bearer token)
- **Consistent Responses**: Unified error handling and data formatting across all endpoints
- **Production Ready**: Comprehensive logging, error handling, and configuration management
- **Browser Limitations Solved**: Two-component design overcomes JavaScript security restrictions
- **Real-time Capable**: Socket.io foundation allows future real-time features
- **Testable Architecture**: Clear component boundaries enable thorough testing strategies
