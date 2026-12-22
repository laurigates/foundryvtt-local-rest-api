# Usage

Installing the module and bridge server, the API, integrations and troubleshooting.

## Features

### Core Endpoints
- 🎲 **Dice Rolling** - `/api/dice/roll` - Roll dice with FoundryVTT's native system
- 👥 **Actor Management** - `/api/actors` - Search and retrieve character/NPC data
- 🎒 **Item Catalog** - `/api/items` - Search equipment, spells, and consumables
- 🗺️ **Scene Information** - `/api/scenes` - Access scene data and current scene
- 🌍 **World Data** - `/api/world` - Get world info, statistics, and system details
- 📚 **Compendium Search** - `/api/compendium/search` - Search compendium pack indexes
- 🩺 **Diagnostics** - `/api/diagnostics/*` - Recent logs, log search, health and error summary

### Advanced Features
- **Real-time Integration** - Hooks into FoundryVTT's live game state
- **Comprehensive Data** - Full access to all FoundryVTT entities
- **Flexible Search** - Query by name, type, properties, and more
- **Combat Awareness** - Access current combat state and initiative
- **Module Integration** - Works alongside existing FoundryVTT modules

## Installation

### Prerequisites
- FoundryVTT v13 or v14 running on your system, with a Gamemaster logged in through a browser (that client answers the bridge's requests)
- Node.js 22.12+ installed for the bridge server

### Step 1: Install FoundryVTT Module
1. In FoundryVTT, go to **Setup** → **Add-on Modules** → **Install Module**
2. Paste this manifest URL:
   ```
   https://github.com/laurigates/foundryvtt-local-rest-api/releases/latest/download/module.json
   ```
3. Click **Install**
4. Enable the module in your world
5. Go to **Settings** → **Configure Settings** → **Module Settings**
6. Find **"Foundry Local REST API"**
7. Check **"Enable REST API"**
8. Open **API Configuration**, generate an API key and copy it. It is shown once; you need it for the bridge server

### Step 2: Set Up Bridge Server
1. Get the bridge server from the repository. The release zip holds only the Foundry module:
   ```bash
   git clone https://github.com/laurigates/foundryvtt-local-rest-api.git
   cd foundryvtt-local-rest-api
   git checkout vX.Y.Z   # the version of the installed module
   cd bridge-server
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure environment:
   ```bash
   cp .env.example .env
   ```

4. Edit `.env` with your settings:
   ```env
   FOUNDRY_URL=http://localhost:30000
   FOUNDRY_USERNAME=your_world_user          # a user in the world, not a foundryvtt.com account
   FOUNDRY_PASSWORD=your_world_user_password
   API_KEY=your_foundry_api_key_here
   API_PORT=3030
   REQUEST_TIMEOUT=5000
   ```

5. Start the bridge server:
   ```bash
   npm start
   ```

### Step 3: Test Connection
The API will be available at: `http://localhost:3030/api/`

Test with:
```bash
# Test bridge server status (no auth required)
curl http://localhost:3030/api/status

# Test authenticated endpoint
curl -H "x-api-key: YOUR_API_KEY" http://localhost:3030/api/actors
```

## API Documentation

### Authentication

All endpoints (except `/api/status`) require authentication via API key:

```bash
# Header method (recommended)
curl -H "x-api-key: YOUR_API_KEY" http://localhost:3030/api/actors

# Bearer token method
curl -H "Authorization: Bearer YOUR_API_KEY" http://localhost:3030/api/actors
```

### Endpoints

#### 🎲 Dice Rolling

**POST** `/api/dice/roll`
```json
{
  "formula": "1d20+5",
  "reason": "Attack roll",
  "advantage": false,
  "disadvantage": false,
  "sendToChat": false
}
```

Response:
```json
{
  "success": true,
  "data": {
    "formula": "1d20+5",
    "total": 18,
    "dice": [{"faces": 20, "results": [{"result": 13, "active": true}]}],
    "critical": {"success": false, "failure": false},
    "timestamp": "2024-01-01T12:00:00Z"
  }
}
```

#### 👥 Actors

**GET** `/api/actors?query=goblin&type=npc&limit=10`

Response:
```json
{
  "success": true,
  "data": [
    {
      "id": "actor123",
      "name": "Goblin Warrior",
      "type": "npc",
      "level": 1,
      "hp": {"current": 7, "max": 7},
      "ac": 15,
      "cr": "1/4"
    }
  ]
}
```

**GET** `/api/actors/:id` - Get detailed actor information

#### 🎒 Items

**GET** `/api/items?query=sword&type=weapon&rarity=rare`

Response:
```json
{
  "success": true,
  "data": [
    {
      "id": "item456",
      "name": "Longsword +1",
      "type": "weapon",
      "rarity": "uncommon",
      "cost": {"value": 15, "denomination": "gp"},
      "damage": {"parts": [["1d8+1", "slashing"]]}
    }
  ]
}
```

#### 🗺️ Scenes

**GET** `/api/scenes/current` - Get active scene
**GET** `/api/scenes/:id` - Get specific scene
**GET** `/api/scenes?query=tavern` - Search scenes

#### Limits and permissions for searches

- `limit` is a whole number from 1 to 100. Numeric parameters accept only plain digits: `" 5"`, `"+5"`, `"20abc"`, `"5.9"` and `"1e9"` answer a `Validation Error`.
- **In practice every request is answered with a GM's permissions.** The answering client is always an active Gamemaster (ADR-0004), so the API key is the only gate. The rules below apply only when the checks run as a non-GM user, which no current deployment does; unit tests cover them.
- For a non-GM user, actors, items and scenes the user cannot read are refused on `get` and left out of search results. The filter runs after `limit` is applied, so a non-GM search can return fewer than `limit` results.
- What a non-GM reads depends on their ownership level:

  | Document | LIMITED | OBSERVER or OWNER |
  |---|---|---|
  | Actor | Reduced fields (as before) | Full; `ownership` only for owners |
  | World item | `id`, `name`, `type`, `img` | Full |
  | Item on an actor | Refused (needs OBSERVER on the actor) | Full |
  | Scene | `id`, `name`, `navName`, `img`, `thumb`, `active`, `navigation` | Full |
  | Active scene | Full, at any level | Full |

#### 🌍 World Information

**GET** `/api/world`

Response:
```json
{
  "success": true,
  "data": {
    "id": "my-world",
    "title": "My Campaign",
    "system": "dnd5e",
    "foundryVersion": "12.331",
    "statistics": {
      "actors": {"total": 45, "byType": {"character": 5, "npc": 40}},
      "scenes": {"total": 12, "active": "Tavern"}
    },
    "combat": {"active": false}
  }
}
```

#### 📚 Compendium Search

**GET** `/api/compendium/search?query=fire&packType=Item&itemType=spell&spellLevel=3&source=2014&compendiumId=dnd5e.spells&limit=20&offset=0`

Searches the indexes of the compendium packs the answering user can see. Every
parameter is optional:

| Parameter | Matches |
|-----------|---------|
| `query` | Entry name, case-insensitive substring |
| `packType` | The pack's document type (`Item`, `Actor`, `JournalEntry`, ...) |
| `itemType` | The entry's `type` (`spell`, `weapon`, `npc`, ...) |
| `spellLevel` | `system.level`, 0 to 9 |
| `source` | Substring of `system.source.rules`, `.book` or `.custom` |
| `compendiumId` | The pack id, e.g. `dnd5e.spells` |
| `limit`, `offset` | Paging: `limit` 1 to 100 (default 20), `offset` from 0 (default 0) |

The response uses the same `{success, data, total, query}` shape as the other
search routes. `data` is the page of entries at `offset`, `total` counts every
match, and `query` echoes the validated parameters:

```json
{
  "success": true,
  "data": [
    {
      "compendiumId": "dnd5e.spells",
      "itemId": "fireball00000001",
      "name": "Fireball",
      "type": "spell",
      "img": "path/to/fireball.webp",
      "system": { "level": 3, "school": "evo", "source": { "rules": "2014" } }
    }
  ],
  "total": 1,
  "query": { "query": "fire", "spellLevel": 3, "limit": 20, "offset": 0 }
}
```

`img` and each `system` field are left out when the index has no value for
them, never sent as `null`. Entries of document types without a `type` field
(a `JournalEntry`, say) report the pack's document type instead.

#### 🩺 Diagnostics

**GET** `/api/diagnostics/logs?lines=50&level=error&since=<ISO time>&source=module&includeStack=false`
**GET** `/api/diagnostics/search?pattern=TypeError&timeframe=3600&level=error&caseSensitive=false`
**GET** `/api/diagnostics/health`
**GET** `/api/diagnostics/errors?timeframe=3600`

`pattern` is a JavaScript regular expression of at most 100 characters. It runs in the GM's browser, so shapes that backtrack badly answer a `Validation Error`: a repeated group containing a quantifier or `|` (`(a+)+`, `(a|b)*`), a backreference (`\1`), and two repeated parts in a row that can match the same text (`.*.*`, `\d+\d*`), also when a group or a part that can match nothing sits between them (`(.*)(.*)`, `.*\b.*`). A `{n,m}` range wider than 16 counts as unbounded, and adjacent bounded repeats may offer at most 256 combined choices (`.{0,16}.{0,16}.{0,16}` is refused). The check is a heuristic, because how long a match takes also depends on the log text. So the search scans only the first 500 characters of each entry's message and stack, and runs in a Worker that is stopped after 2 seconds; a search that runs out of time also answers a `Validation Error` (HTTP 400 through the bridge). See [ADR-0007](adrs/0007-log-search-time-limit.md).

These read the log buffer the module keeps in the answering browser and answer
in the `{success, data}` envelope. `logs` applies `level`, `since` and `source`
to the whole buffer and then returns the last `lines` entries (50 unless set).

`health` counts everybody's messages in `logs.recentErrors` and
`logs.recentWarnings`, and this module's own in `logs.ownErrors` and
`logs.ownWarnings`. `status` follows the module's own: `healthy`, `warning`
from 1 error or 5 warnings, `critical` from 3 errors or 10 warnings.

Only a Gamemaster's browser fills the buffer, and only while the API is
enabled. Its console then names `console-capture.js` as the source of every
message; add that file to the browser's ignore list to see the real one. Optional fields (`stack`, `server.uptime`,
`performance.memory`) are omitted when absent; in a browser there is no
process uptime or memory figure to report.

### Error Handling

All endpoints return errors in a consistent format:
```json
{
  "success": false,
  "error": "Error Type",
  "message": "Detailed error description"
}
```

## Integration Examples

### FoundryVTT MCP Server

foundryvtt-mcp uses this bridge in **dual mode**: Socket.IO to Foundry stays
primary, and the bridge adds what only a browser client computes. Set the
bridge URL and key alongside the Socket.IO credentials:
```env
FOUNDRY_URL=http://localhost:30000          # Foundry itself, not the bridge
FOUNDRY_USERNAME=...                        # Socket.IO world user
FOUNDRY_PASSWORD=...
FOUNDRY_REST_URL=http://localhost:3030      # this bridge
FOUNDRY_API_KEY=your_local_api_key_here
```
A key without `FOUNDRY_REST_URL` and credentials selects the MCP's deprecated
REST-only mode; `USE_REST_MODULE` is not read by the MCP.

### Custom JavaScript

```javascript
const API_KEY = 'your_api_key_here';
const BASE_URL = 'http://localhost:3030/api';

async function rollInitiative() {
  const response = await fetch(`${BASE_URL}/dice/roll`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': API_KEY
    },
    body: JSON.stringify({
      formula: '1d20+2',
      reason: 'Initiative'
    })
  });

  const result = await response.json();
  console.log(`Initiative: ${result.data.total}`);
}
```

### Python Example

```python
import requests

class FoundryAPI:
    def __init__(self, base_url, api_key):
        self.base_url = base_url
        self.headers = {'x-api-key': api_key}

    def search_actors(self, query, actor_type=None):
        params = {'query': query}
        if actor_type:
            params['type'] = actor_type

        response = requests.get(
            f"{self.base_url}/actors",
            headers=self.headers,
            params=params
        )
        return response.json()

# Usage
api = FoundryAPI('http://localhost:3030/api', 'your_api_key')
goblins = api.search_actors('goblin', 'npc')
```

## Comparison: Local vs Third-Party

| Feature | **Local Module** | Third-Party Relay |
|---------|------------------|-------------------|
| **Privacy** | ✅ 100% Local | ❌ Data sent externally |
| **Security** | ✅ Your API keys | ❌ External service keys |
| **Reliability** | ✅ No external dependencies | ❌ Relies on external service |
| **Performance** | ✅ Direct local access | ❌ Network latency |
| **Cost** | ✅ Free forever | ❓ Potential service fees |
| **Control** | ✅ Full control | ❌ Service provider dependent |

## Troubleshooting

### Common Issues

**API returns 401 Unauthorized**
- Check your API key is correct and matches the FoundryVTT module setting
- Ensure the FoundryVTT module is enabled
- Verify the `x-api-key` header is being sent properly
- Check that the API key in bridge server `.env` matches FoundryVTT

**Cannot connect to API**
- Verify bridge server is running on port 3030
- Check FoundryVTT is running and accessible
- Ensure bridge server can connect to FoundryVTT WebSocket
- Check firewall settings for ports 3030 and 30000

**Bridge Server Connection Issues**
- Verify `FOUNDRY_URL` in `.env` points to correct FoundryVTT instance
- Check FoundryVTT WebSocket is enabled
- Ensure no proxy interfering with WebSocket connection
- Try increasing `REQUEST_TIMEOUT` in `.env`

**Empty search results**
- Check your query parameters are correctly formatted
- Verify the data exists in your FoundryVTT world
- Check FoundryVTT module logs for any processing errors
- Try broader search terms

### Component Status Check

**Check FoundryVTT Module:**
1. Verify module is enabled in world
2. Check that API Configuration says a key is set
3. Look for socket connection messages in browser console

**Check Bridge Server:**
1. Ensure server starts without errors
2. Test status endpoint: `curl http://localhost:3030/api/status`
3. Check server logs for connection status
4. Verify WebSocket connection to FoundryVTT

### Component Status Check

**Check FoundryVTT Module:**
1. Verify module is enabled in world
2. Check that API Configuration says a key is set
3. Look for socket connection messages in browser console

**Check Bridge Server:**
1. Ensure server starts without errors: `npm start`
2. Test status endpoint: `curl http://localhost:3030/api/status`
3. Check server logs for connection status
4. Verify WebSocket connection to FoundryVTT

### Message Flow Debugging

```
1. Client Request    2. HTTP Validation    3. Socket Message     4. Data Processing
┌─────────────┐     ┌─────────────────┐    ┌─────────────────┐   ┌─────────────────┐
│ Your App    │────>│ Bridge Server   │───>│ FoundryVTT      │──>│ Game Data       │
│ curl/fetch  │     │ Port 3030       │    │ Module          │   │ Collections     │
└─────────────┘     └─────────────────┘    └─────────────────┘   └─────────────────┘
                           │                        │                      │
                           ▼                        ▼                      ▼
                    • Validate API key       • Re-authenticate        • Query actors,
                    • Parse request          • Route to handler         items, scenes
                    • Forward via Socket.io  • Process request         • Format response
                    • Return HTTP response   • Send back result        • Return data
```

**Debug each step:**
1. Test bridge server: `curl http://localhost:3030/api/status`
2. Test authentication: `curl -H "x-api-key: KEY" http://localhost:3030/api/actors`
3. Check FoundryVTT console for socket messages
4. Verify module is processing requests and returning data

### Debug Mode

**Enable detailed logging:**

**Bridge Server:**
```bash
LOG_LEVEL=debug npm start
```

**FoundryVTT Module:**
Enable **"Log API Requests"** in module settings to see all incoming socket messages in the FoundryVTT console.
