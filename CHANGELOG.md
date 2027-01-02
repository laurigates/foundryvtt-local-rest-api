# Changelog

## [3.0.2](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v3.0.1...v3.0.2) (2027-01-02)


### Miscellaneous

* **deps:** pin dependencies ([#60](https://github.com/laurigates/foundryvtt-local-rest-api/issues/60)) ([09649b9](https://github.com/laurigates/foundryvtt-local-rest-api/commit/09649b9a680638a7b9bee6fb366470828d62b95f))
* **deps:** update babel monorepo to ^7.29.17 ([#72](https://github.com/laurigates/foundryvtt-local-rest-api/issues/72)) ([0e85a93](https://github.com/laurigates/foundryvtt-local-rest-api/commit/0e85a9366117d4d0167697be224be9509e2079f5))

## [3.0.1](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v3.0.0...v3.0.1) (2026-12-26)


### Bug Fixes

* **bridge:** answer malformed JSON with 400, and add mutation tests ([#96](https://github.com/laurigates/foundryvtt-local-rest-api/issues/96)) ([4a34477](https://github.com/laurigates/foundryvtt-local-rest-api/commit/4a3447730bc7420334f854ffab43f42466181122))


### Documentation

* update the production deployment guide for 3.0.0 ([#95](https://github.com/laurigates/foundryvtt-local-rest-api/issues/95)) ([72642aa](https://github.com/laurigates/foundryvtt-local-rest-api/commit/72642aad8976efad4159ea288bb3df4c897a3762))


### Miscellaneous

* adopt the shared tooling standard ([#93](https://github.com/laurigates/foundryvtt-local-rest-api/issues/93)) ([6db9ac8](https://github.com/laurigates/foundryvtt-local-rest-api/commit/6db9ac879a08e25dec386f7c118272f00d68fcf9))

## [3.0.0](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v2.3.5...v3.0.0) (2026-12-22)


### ⚠ BREAKING CHANGES

* **bridge:** the fields of GET /api/diagnostics/connection (`timestamp`, `connection`, `troubleshooting`, `quickCheck`) are now under `data`, and its error response no longer has `basicStatus`.
* **auth:** update the module and the bridge server together; 2.x and 3.x refuse each other. The answering Gamemaster's browser must open Foundry over HTTPS or on localhost. Regenerate the API key after updating, because players could read the old one.

### Features

* **bridge:** publish the bridge server image to GHCR on release ([#83](https://github.com/laurigates/foundryvtt-local-rest-api/issues/83)) ([7e3904e](https://github.com/laurigates/foundryvtt-local-rest-api/commit/7e3904e0e3a189a6b9e3e6f424371746fe9fea07))


### Bug Fixes

* **auth:** keep the API key away from players ([#75](https://github.com/laurigates/foundryvtt-local-rest-api/issues/75)) ([7833749](https://github.com/laurigates/foundryvtt-local-rest-api/commit/78337491cd01044615ec4fb9ed9db7dc69af3f93))
* **auth:** stop trusting a demoted GM at once, and protect a new key from an old one ([#92](https://github.com/laurigates/foundryvtt-local-rest-api/issues/92)) ([7a43d03](https://github.com/laurigates/foundryvtt-local-rest-api/commit/7a43d03242bf3554088c65ebc35a82f5bc6a43e5))
* **bridge:** answer the connection route in the {success, data} envelope ([#77](https://github.com/laurigates/foundryvtt-local-rest-api/issues/77)) ([e2dd94c](https://github.com/laurigates/foundryvtt-local-rest-api/commit/e2dd94c14601945d09a98bc1ca97fdfba9bde1cd)), closes [#39](https://github.com/laurigates/foundryvtt-local-rest-api/issues/39)
* **bridge:** cancel request timeouts when the socket disconnects ([#79](https://github.com/laurigates/foundryvtt-local-rest-api/issues/79)) ([aed1e81](https://github.com/laurigates/foundryvtt-local-rest-api/commit/aed1e810d98a148d0bec746dcf712b32a4a20927)), closes [#14](https://github.com/laurigates/foundryvtt-local-rest-api/issues/14)
* **bridge:** log in to Foundry or say why, and again after a restart ([#76](https://github.com/laurigates/foundryvtt-local-rest-api/issues/76)) ([94e939d](https://github.com/laurigates/foundryvtt-local-rest-api/commit/94e939d1df53f45f0ef31d27defd37045256a611))
* **bridge:** report an unreachable Foundry as that, not as a failed login ([#89](https://github.com/laurigates/foundryvtt-local-rest-api/issues/89)) ([8a71adb](https://github.com/laurigates/foundryvtt-local-rest-api/commit/8a71adbf56e56fd2428ff15c5124f086055dba6e))
* **deps:** clear the high and critical npm advisories ([#82](https://github.com/laurigates/foundryvtt-local-rest-api/issues/82)) ([aecbe06](https://github.com/laurigates/foundryvtt-local-rest-api/commit/aecbe066e9eedabe2e708db31b8d2509160f0474))
* **diagnostics:** judge health by the module's own errors ([#84](https://github.com/laurigates/foundryvtt-local-rest-api/issues/84)) ([137bb7d](https://github.com/laurigates/foundryvtt-local-rest-api/commit/137bb7d4122c5f84fcd3902c3e8ceb573d30761d))
* **diagnostics:** stop a log capture that turns out to be a player's ([#91](https://github.com/laurigates/foundryvtt-local-rest-api/issues/91)) ([2ffd101](https://github.com/laurigates/foundryvtt-local-rest-api/commit/2ffd101b99fb76364b2fdbfd33982d0c7dd6cda2))
* **items:** report weapon reach and accept older recovery formulas ([#90](https://github.com/laurigates/foundryvtt-local-rest-api/issues/90)) ([9cfdfb2](https://github.com/laurigates/foundryvtt-local-rest-api/commit/9cfdfb232d06db80725a19e1e29ba4c7118ed6d4))
* read item, scene and world details from current Foundry and dnd5e fields ([#85](https://github.com/laurigates/foundryvtt-local-rest-api/issues/85)) ([f4febc1](https://github.com/laurigates/foundryvtt-local-rest-api/commit/f4febc11b0f31a584271fc3931e0811c02da9bd3))
* report the installed module version and drop the unused query system ([#86](https://github.com/laurigates/foundryvtt-local-rest-api/issues/86)) ([2150a69](https://github.com/laurigates/foundryvtt-local-rest-api/commit/2150a69cf5a3c3ca4dd3ae489263b2a896eb76ce))


### Documentation

* correct the install steps and release pipeline description ([#87](https://github.com/laurigates/foundryvtt-local-rest-api/issues/87)) ([62f9fda](https://github.com/laurigates/foundryvtt-local-rest-api/commit/62f9fda3dd4bf1904705e77d2903c9a89463a9dc))
* fix the PRD table of contents and drop a stale change summary ([#80](https://github.com/laurigates/foundryvtt-local-rest-api/issues/80)) ([8dc8851](https://github.com/laurigates/foundryvtt-local-rest-api/commit/8dc8851df8aadf37211f2637d75f715e8f5366ec)), closes [#30](https://github.com/laurigates/foundryvtt-local-rest-api/issues/30)


### Miscellaneous

* clear the Knip baseline and the dead test:production script ([#81](https://github.com/laurigates/foundryvtt-local-rest-api/issues/81)) ([656fa17](https://github.com/laurigates/foundryvtt-local-rest-api/commit/656fa17baceb0d25ce9ef144751e34b0d17c6610)), closes [#36](https://github.com/laurigates/foundryvtt-local-rest-api/issues/36) [#29](https://github.com/laurigates/foundryvtt-local-rest-api/issues/29)

## [2.3.5](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v2.3.4...v2.3.5) (2026-12-20)


### Miscellaneous

* **deps:** update all non-major dependencies ([#70](https://github.com/laurigates/foundryvtt-local-rest-api/issues/70)) ([be3211a](https://github.com/laurigates/foundryvtt-local-rest-api/commit/be3211a19ab3fd006b4b6856fc6ebfcd261fc812))
* **deps:** update dependency babel-jest to v30.5.2 ([#74](https://github.com/laurigates/foundryvtt-local-rest-api/issues/74)) ([93180cd](https://github.com/laurigates/foundryvtt-local-rest-api/commit/93180cde2eb292f48bca382598b4a03a4eeb8806))

## [2.3.4](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v2.3.3...v2.3.4) (2026-12-19)


### Bug Fixes

* **deps:** pin dependencies ([#58](https://github.com/laurigates/foundryvtt-local-rest-api/issues/58)) ([f58671c](https://github.com/laurigates/foundryvtt-local-rest-api/commit/f58671c51e3fd6f7c0790fca23fec2a7d9fc9d58))

## [2.3.3](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v2.3.2...v2.3.3) (2026-12-18)


### Bug Fixes

* **deps:** update all non-major dependencies ([#66](https://github.com/laurigates/foundryvtt-local-rest-api/issues/66)) ([714e42e](https://github.com/laurigates/foundryvtt-local-rest-api/commit/714e42e5415786cb540adb66c876aea6d43d4221))


### Miscellaneous

* **claude:** reconcile Claude Code config with the repo baseline ([#67](https://github.com/laurigates/foundryvtt-local-rest-api/issues/67)) ([51eb5df](https://github.com/laurigates/foundryvtt-local-rest-api/commit/51eb5df58bffc37c551b253c647e79a95405bd89))
* **deps:** pin node.js ([#57](https://github.com/laurigates/foundryvtt-local-rest-api/issues/57)) ([f5625dd](https://github.com/laurigates/foundryvtt-local-rest-api/commit/f5625dd5368afa16952c328e66d1dc43d4e52ebe))

## [2.3.2](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v2.3.1...v2.3.2) (2026-12-09)


### Miscellaneous

* **claude:** reconcile Claude Code config with the repo baseline ([#63](https://github.com/laurigates/foundryvtt-local-rest-api/issues/63)) ([d7dab37](https://github.com/laurigates/foundryvtt-local-rest-api/commit/d7dab37d1dc1d6ba71e5810545eac75dc1d15113))

## [2.3.1](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v2.3.0...v2.3.1) (2026-12-06)


### Miscellaneous

* **deps:** update babel monorepo to ^7.29.6 ([#61](https://github.com/laurigates/foundryvtt-local-rest-api/issues/61)) ([d6d2dc4](https://github.com/laurigates/foundryvtt-local-rest-api/commit/d6d2dc4e5dd359d7d80b3267292f3b50eb962028))

## [2.3.0](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v2.2.0...v2.3.0) (2026-11-28)


### Features

* **diagnostics:** stop a log search that runs past 2 seconds ([8d29b38](https://github.com/laurigates/foundryvtt-local-rest-api/commit/8d29b38e7077ddf7b85ea3fc6bcbf2d27c0c0ac3)), closes [#53](https://github.com/laurigates/foundryvtt-local-rest-api/issues/53)


### Bug Fixes

* **bridge:** answer the module's Validation Error with 400 on every route ([3ff40dc](https://github.com/laurigates/foundryvtt-local-rest-api/commit/3ff40dc618c604638534ebef472091d83e089dff)), closes [#53](https://github.com/laurigates/foundryvtt-local-rest-api/issues/53)
* **diagnostics:** classes and bounded repeats do not separate unbounded runs ([2a56351](https://github.com/laurigates/foundryvtt-local-rest-api/commit/2a563517f26e2a2d4b0df2ad070d2f993521b131)), closes [#53](https://github.com/laurigates/foundryvtt-local-rest-api/issues/53)
* **diagnostics:** fall back in-thread when a CSP refuses the search Worker ([79a00f5](https://github.com/laurigates/foundryvtt-local-rest-api/commit/79a00f5aac434a61aa518a9586af9b0b0eacc9a8)), closes [#53](https://github.com/laurigates/foundryvtt-local-rest-api/issues/53)
* **diagnostics:** skip the search Worker after a page has refused one ([d2c7413](https://github.com/laurigates/foundryvtt-local-rest-api/commit/d2c7413c1be042b7ebfc71ad9054fff0dbff95cb)), closes [#53](https://github.com/laurigates/foundryvtt-local-rest-api/issues/53)
* **diagnostics:** write the log-search Worker program as literal text ([4c833d4](https://github.com/laurigates/foundryvtt-local-rest-api/commit/4c833d4ddf77875cb890fa413f776f1fa35ef3ca)), closes [#53](https://github.com/laurigates/foundryvtt-local-rest-api/issues/53)


### Documentation

* **adr:** ADR-0007, log search runs in a Worker with a time limit ([d901354](https://github.com/laurigates/foundryvtt-local-rest-api/commit/d901354afdb76b0663383542f3c47982d91d849a)), closes [#53](https://github.com/laurigates/foundryvtt-local-rest-api/issues/53)
* **adr:** permission checks run as the answering GM; the key is the gate ([b04a22a](https://github.com/laurigates/foundryvtt-local-rest-api/commit/b04a22afe05964898ef490619c7ac3e5841bfa32)), closes [#53](https://github.com/laurigates/foundryvtt-local-rest-api/issues/53)

## [2.2.0](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v2.1.3...v2.2.0) (2026-11-28)


### Features

* **validation:** validate items, scenes, world and diagnostics input ([41539fc](https://github.com/laurigates/foundryvtt-local-rest-api/commit/41539fc25f5984628704d53dcb20ed8d9d8e8c8d)), closes [#47](https://github.com/laurigates/foundryvtt-local-rest-api/issues/47)


### Bug Fixes

* **diagnostics:** bound chains of small repeats in the regex guard ([15894a5](https://github.com/laurigates/foundryvtt-local-rest-api/commit/15894a5279bc25783f653acaf9ebf41b11ff3561)), closes [#50](https://github.com/laurigates/foundryvtt-local-rest-api/issues/50)
* **diagnostics:** carry adjacency across group edges in the regex guard ([2ed1181](https://github.com/laurigates/foundryvtt-local-rest-api/commit/2ed1181107bd7b453523518a24f2d3de84ac5ebd)), closes [#50](https://github.com/laurigates/foundryvtt-local-rest-api/issues/50)
* **diagnostics:** count a group's choices in the regex guard's product ([ac86b92](https://github.com/laurigates/foundryvtt-local-rest-api/commit/ac86b9222044c1d4aecf52be23c6a7211ec49a66)), closes [#50](https://github.com/laurigates/foundryvtt-local-rest-api/issues/50)
* **diagnostics:** let parts that match nothing not separate repeats ([21feab4](https://github.com/laurigates/foundryvtt-local-rest-api/commit/21feab48736c5cb27e4677d4d7b9cb44d866ba0d)), closes [#50](https://github.com/laurigates/foundryvtt-local-rest-api/issues/50)
* **diagnostics:** refuse regex shapes that hang the log search ([4f46169](https://github.com/laurigates/foundryvtt-local-rest-api/commit/4f461694233091731577887d6a673f0f6858324c)), closes [#50](https://github.com/laurigates/foundryvtt-local-rest-api/issues/50)
* **diagnostics:** treat large {n,m} bounds as unbounded in the regex guard ([2dd6847](https://github.com/laurigates/foundryvtt-local-rest-api/commit/2dd684788b3e3e182d016e3010cabe99af59e072)), closes [#50](https://github.com/laurigates/foundryvtt-local-rest-api/issues/50)
* **permissions:** answer scenes.get for the active scene like scenes.current ([c442a2f](https://github.com/laurigates/foundryvtt-local-rest-api/commit/c442a2f02174a3ca552212fdc973b0f6c6fee22a)), closes [#50](https://github.com/laurigates/foundryvtt-local-rest-api/issues/50)
* **permissions:** check reads by ownership level, for items and scenes too ([9b30cc6](https://github.com/laurigates/foundryvtt-local-rest-api/commit/9b30cc63bf8db9d1bd3c2f7a401724bc14e80347)), closes [#15](https://github.com/laurigates/foundryvtt-local-rest-api/issues/15) [#50](https://github.com/laurigates/foundryvtt-local-rest-api/issues/50)
* **permissions:** give LIMITED readers directory fields of items and scenes ([2676dcf](https://github.com/laurigates/foundryvtt-local-rest-api/commit/2676dcf1439865e35748bb87197e6bfa730bd59c)), closes [#50](https://github.com/laurigates/foundryvtt-local-rest-api/issues/50)
* **permissions:** keep the active scene in non-GM scene searches ([381a289](https://github.com/laurigates/foundryvtt-local-rest-api/commit/381a28967a51046ef3530e8d732d75abed11853e)), closes [#50](https://github.com/laurigates/foundryvtt-local-rest-api/issues/50)
* **validation:** accept whole numbers only in numeric fields ([3b43bf8](https://github.com/laurigates/foundryvtt-local-rest-api/commit/3b43bf86f645d8773e858b70b7363babd5c19915)), closes [#50](https://github.com/laurigates/foundryvtt-local-rest-api/issues/50)


### Documentation

* **adr:** record named operations only, move agent instructions to AGENTS.md ([#46](https://github.com/laurigates/foundryvtt-local-rest-api/issues/46)) ([8c7feca](https://github.com/laurigates/foundryvtt-local-rest-api/commit/8c7fecaec038a36f0abe9270e28032c364b7001f))


### Miscellaneous

* **permissions:** drop role entries for operations that do not exist ([b9aa967](https://github.com/laurigates/foundryvtt-local-rest-api/commit/b9aa9672c460e355acdba8e386983adadc33c85c)), closes [#50](https://github.com/laurigates/foundryvtt-local-rest-api/issues/50)

## [2.1.3](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v2.1.2...v2.1.3) (2026-11-25)


### Miscellaneous

* **claude:** reconcile Claude Code config with the repo baseline ([#43](https://github.com/laurigates/foundryvtt-local-rest-api/issues/43)) ([b1c78e8](https://github.com/laurigates/foundryvtt-local-rest-api/commit/b1c78e87acd53b9fef41301448a2866515cd6862))
* **deps:** update dependency @babel/core to v7.29.6 [security] ([#26](https://github.com/laurigates/foundryvtt-local-rest-api/issues/26)) ([67e4b1e](https://github.com/laurigates/foundryvtt-local-rest-api/commit/67e4b1eb11e3e81bbfa36ed29ce23ba91f30a45e))

## [2.1.2](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v2.1.1...v2.1.2) (2026-11-24)


### Documentation

* add README banner and GitHub social preview image ([#23](https://github.com/laurigates/foundryvtt-local-rest-api/issues/23)) ([b845d67](https://github.com/laurigates/foundryvtt-local-rest-api/commit/b845d67abd6901357c5d9c523015a62e612aa55a))
* slim README and move detail into docs/ pages ([30f7006](https://github.com/laurigates/foundryvtt-local-rest-api/commit/30f7006d9377b60ac18f439f8e081e25fc342b34))


### Miscellaneous

* add Biome formatter for JavaScript ([fec059d](https://github.com/laurigates/foundryvtt-local-rest-api/commit/fec059da75edd3bc3305e19dcc90e0dd60cf7e39))
* add pre-commit, justfile, mise, editorconfig and security policy ([a2b48f3](https://github.com/laurigates/foundryvtt-local-rest-api/commit/a2b48f3233413a01e27be98c199d4d0412996c93))
* **bridge:** move to Node 24 image and engines &gt;=22.12 ([#35](https://github.com/laurigates/foundryvtt-local-rest-api/issues/35)) ([d273d79](https://github.com/laurigates/foundryvtt-local-rest-api/commit/d273d7997d6558fb484d0cb83e3952d581f76640))
* **deps:** add Knip dead-code scan with baseline ([ebc1774](https://github.com/laurigates/foundryvtt-local-rest-api/commit/ebc177432300fc9728b01c10f28eaec8875a50b7))
* **git:** ignore Claude Code runtime state ([a102767](https://github.com/laurigates/foundryvtt-local-rest-api/commit/a102767fa510c57fe7cdb2bb8730e7598b2d7f98))
* **lint:** add ESLint config block for module tests ([92aa17c](https://github.com/laurigates/foundryvtt-local-rest-api/commit/92aa17ccbfcde997b6674da6183b63650ee410ee))
* **mcp:** add repo-level .mcp.json with core servers ([cc6bbfd](https://github.com/laurigates/foundryvtt-local-rest-api/commit/cc6bbfde3178cceccc1265ef1aac95780188c60b))

## [2.1.1](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v2.1.0...v2.1.1) (2026-11-24)


### Bug Fixes

* **manifest:** declare Foundry 14.369 as verified ([#21](https://github.com/laurigates/foundryvtt-local-rest-api/issues/21)) ([03dc580](https://github.com/laurigates/foundryvtt-local-rest-api/commit/03dc5805e82c22d612fe4ff621d9d42de47d11c7))

## [2.1.0](https://github.com/laurigates/foundryvtt-local-rest-api/compare/v2.0.0...v2.1.0) (2026-11-24)


### Features

* port the module and bridge server to FoundryVTT v14 ([#4](https://github.com/laurigates/foundryvtt-local-rest-api/issues/4)) ([7ba20e6](https://github.com/laurigates/foundryvtt-local-rest-api/commit/7ba20e6d373c8158c69662e0531ded9f2767ab67))
* release-please workflow, ADRs and production deployment guide ([#7](https://github.com/laurigates/foundryvtt-local-rest-api/issues/7)) ([e3cc7ae](https://github.com/laurigates/foundryvtt-local-rest-api/commit/e3cc7ae61a78569374c7f6117af59beedef15c93))


### Miscellaneous

* commit the bridge-server work-in-progress ([#3](https://github.com/laurigates/foundryvtt-local-rest-api/issues/3)) ([ba714a5](https://github.com/laurigates/foundryvtt-local-rest-api/commit/ba714a567ec7a84d967c59d270762dd85603ce7a))

## [0.7.0](https://github.com/laurigates/foundryvtt-mcp/compare/foundryvtt-local-rest-api-module-v0.6.0...foundryvtt-local-rest-api-module-v0.7.0) (2025-06-23)


### Miscellaneous Chores

* **foundryvtt-local-rest-api-module:** Synchronize containers-moodle versions

## [0.6.0](https://github.com/laurigates/foundryvtt-mcp/compare/foundryvtt-local-rest-api-module-v0.5.0...foundryvtt-local-rest-api-module-v0.6.0) (2025-06-23)


### Features

* Add Foundry Local REST API module ([7f8383a](https://github.com/laurigates/foundryvtt-mcp/commit/7f8383a9b54b3c374d960aad7f97b0b5ecff7d6d))
* add FoundryVTT v13 compatibility and API key configuration UI ([#20](https://github.com/laurigates/foundryvtt-mcp/issues/20)) ([c61559f](https://github.com/laurigates/foundryvtt-mcp/commit/c61559f758a14f4e1bb0d756b88758c10f120760))
* **foundryvtt-local-rest-api:** add local REST API module for FoundryVTT ([ad8b506](https://github.com/laurigates/foundryvtt-mcp/commit/ad8b5060ca231ffefa389cad1e6c8f68f4a4e069))


### Bug Fixes

* **author:** update author email ([#12](https://github.com/laurigates/foundryvtt-mcp/issues/12)) ([06e3895](https://github.com/laurigates/foundryvtt-mcp/commit/06e38952cce20a6517725f4a6dc7bbdf9c044661))
* Update module metadata and URLs ([#9](https://github.com/laurigates/foundryvtt-mcp/issues/9)) ([06aeed4](https://github.com/laurigates/foundryvtt-mcp/commit/06aeed46e584ba4c68762934110ea22a6566c5fb))
* update release-please workflow permissions and configuration ([#4](https://github.com/laurigates/foundryvtt-mcp/issues/4)) ([e7528db](https://github.com/laurigates/foundryvtt-mcp/commit/e7528db011e4de1d02020769abf65fb711f8ac12))
* update release-please workflow permissions and configuration ([#5](https://github.com/laurigates/foundryvtt-mcp/issues/5)) ([7e2ea4f](https://github.com/laurigates/foundryvtt-mcp/commit/7e2ea4f9d8bf6a6d3a1dce866e3f487110b00a53))


### Miscellaneous

* release main ([cbac663](https://github.com/laurigates/foundryvtt-mcp/commit/cbac663ae79aeeb9bd98ada23823ea04cf41ebb6))
* release main ([0a6b436](https://github.com/laurigates/foundryvtt-mcp/commit/0a6b436ddd4af83c4dd0c3cb2802f1bb4d8a0047))
* release main ([#10](https://github.com/laurigates/foundryvtt-mcp/issues/10)) ([25bb8ec](https://github.com/laurigates/foundryvtt-mcp/commit/25bb8ec2593e9dd83f11501463a20bda492b6441))
* release main ([#13](https://github.com/laurigates/foundryvtt-mcp/issues/13)) ([2d1fdf5](https://github.com/laurigates/foundryvtt-mcp/commit/2d1fdf5f8de659dd95972000874d3b3dc1a5d0fc))
* release main ([#14](https://github.com/laurigates/foundryvtt-mcp/issues/14)) ([4feba6d](https://github.com/laurigates/foundryvtt-mcp/commit/4feba6da1c3bba91c7ef6ea0b3d52a5a043e78bc))
* release main ([#2](https://github.com/laurigates/foundryvtt-mcp/issues/2)) ([4b9110d](https://github.com/laurigates/foundryvtt-mcp/commit/4b9110df6c978942affa1f20f68f7a9fdd548e32))
* release main ([#21](https://github.com/laurigates/foundryvtt-mcp/issues/21)) ([5f590b0](https://github.com/laurigates/foundryvtt-mcp/commit/5f590b003f164c73bb71d695c8215ac07ca8a49a))
* release main ([#3](https://github.com/laurigates/foundryvtt-mcp/issues/3)) ([e7af313](https://github.com/laurigates/foundryvtt-mcp/commit/e7af3136d5f681e7b3c8dcf1511dccc59e990ff9))

## [0.5.0](https://github.com/laurigates/foundryvtt-mcp/compare/v0.4.3...v0.5.0) (2025-06-23)


### Features

* add FoundryVTT v13 compatibility and API key configuration UI ([#20](https://github.com/laurigates/foundryvtt-mcp/issues/20)) ([c61559f](https://github.com/laurigates/foundryvtt-mcp/commit/c61559f758a14f4e1bb0d756b88758c10f120760))

## [0.4.3](https://github.com/laurigates/foundryvtt-mcp/compare/v0.4.2...v0.4.3) (2025-06-23)


### Bug Fixes

* **author:** update author email ([#12](https://github.com/laurigates/foundryvtt-mcp/issues/12)) ([06e3895](https://github.com/laurigates/foundryvtt-mcp/commit/06e38952cce20a6517725f4a6dc7bbdf9c044661))


### Miscellaneous

* release main ([#13](https://github.com/laurigates/foundryvtt-mcp/issues/13)) ([2d1fdf5](https://github.com/laurigates/foundryvtt-mcp/commit/2d1fdf5f8de659dd95972000874d3b3dc1a5d0fc))

## [0.4.2](https://github.com/laurigates/foundryvtt-mcp/compare/v0.4.1...v0.4.2) (2025-06-23)


### Bug Fixes

* **author:** update author email ([#12](https://github.com/laurigates/foundryvtt-mcp/issues/12)) ([06e3895](https://github.com/laurigates/foundryvtt-mcp/commit/06e38952cce20a6517725f4a6dc7bbdf9c044661))

## [0.4.1](https://github.com/laurigates/foundryvtt-mcp/compare/v0.4.0...v0.4.1) (2025-06-23)


### Bug Fixes

* Update module metadata and URLs ([#9](https://github.com/laurigates/foundryvtt-mcp/issues/9)) ([06aeed4](https://github.com/laurigates/foundryvtt-mcp/commit/06aeed46e584ba4c68762934110ea22a6566c5fb))

## [0.4.0](https://github.com/laurigates/foundryvtt-mcp/compare/v0.3.0...v0.4.0) (2025-06-21)


### Features

* Add Foundry Local REST API module ([7f8383a](https://github.com/laurigates/foundryvtt-mcp/commit/7f8383a9b54b3c374d960aad7f97b0b5ecff7d6d))
* **foundryvtt-local-rest-api:** add local REST API module for FoundryVTT ([ad8b506](https://github.com/laurigates/foundryvtt-mcp/commit/ad8b5060ca231ffefa389cad1e6c8f68f4a4e069))


### Bug Fixes

* update release-please workflow permissions and configuration ([#4](https://github.com/laurigates/foundryvtt-mcp/issues/4)) ([e7528db](https://github.com/laurigates/foundryvtt-mcp/commit/e7528db011e4de1d02020769abf65fb711f8ac12))
* update release-please workflow permissions and configuration ([#5](https://github.com/laurigates/foundryvtt-mcp/issues/5)) ([7e2ea4f](https://github.com/laurigates/foundryvtt-mcp/commit/7e2ea4f9d8bf6a6d3a1dce866e3f487110b00a53))


### Miscellaneous

* release main ([cbac663](https://github.com/laurigates/foundryvtt-mcp/commit/cbac663ae79aeeb9bd98ada23823ea04cf41ebb6))
* release main ([0a6b436](https://github.com/laurigates/foundryvtt-mcp/commit/0a6b436ddd4af83c4dd0c3cb2802f1bb4d8a0047))
* release main ([#2](https://github.com/laurigates/foundryvtt-mcp/issues/2)) ([4b9110d](https://github.com/laurigates/foundryvtt-mcp/commit/4b9110df6c978942affa1f20f68f7a9fdd548e32))

## [0.3.0](https://github.com/laurigates/foundryvtt-mcp/compare/v0.2.0...v0.3.0) (2025-06-16)


### Features

* Add Foundry Local REST API module ([7f8383a](https://github.com/laurigates/foundryvtt-mcp/commit/7f8383a9b54b3c374d960aad7f97b0b5ecff7d6d))
* **foundryvtt-local-rest-api:** add local REST API module for FoundryVTT ([ad8b506](https://github.com/laurigates/foundryvtt-mcp/commit/ad8b5060ca231ffefa389cad1e6c8f68f4a4e069))


### Miscellaneous

* release main ([cbac663](https://github.com/laurigates/foundryvtt-mcp/commit/cbac663ae79aeeb9bd98ada23823ea04cf41ebb6))
* release main ([0a6b436](https://github.com/laurigates/foundryvtt-mcp/commit/0a6b436ddd4af83c4dd0c3cb2802f1bb4d8a0047))

## [0.2.0](https://github.com/laurigates/foundryvtt-mcp/compare/v0.1.0...v0.2.0) (2025-06-16)


### Features

* **foundryvtt-local-rest-api:** add local REST API module for FoundryVTT ([ad8b506](https://github.com/laurigates/foundryvtt-mcp/commit/ad8b5060ca231ffefa389cad1e6c8f68f4a4e069))
