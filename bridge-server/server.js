/**
 * Entry point of the bridge server: reads .env and starts it.
 * The server itself is lib/bridge-server.js.
 */

import dotenv from 'dotenv';
import { BridgeServer } from './lib/bridge-server.js';

dotenv.config();

new BridgeServer().start();
