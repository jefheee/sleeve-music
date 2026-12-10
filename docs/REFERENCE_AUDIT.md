# Auditoria Técnica dos Repositórios de Referência (`_reference_repos/`)

Este documento consolida as descobertas extraídas diretamente do código-fonte dos quatro repositórios de referência clonados em `_reference_repos/` (ignorados via `.gitignore`) e define como o **Sleeve** reimplementa cada padrão de forma limpa, segura e independente em TypeScript.

---

## 1. `watsonbox/exportify`

### 1.1 Fluxo OAuth PKCE (`src/auth.ts`)
- **Fluxo:** Authorization Code with PKCE (`S256`) sem `client_secret` no client.
- **Geração de Verifier & Challenge:**
  - `code_verifier`: 64 caracteres aleatórios gerados via `crypto.getRandomValues(new Uint8Array(64))` mapeados sobre alfabeto alfanumérico (`A-Z`, `a-z`, `0-9`).
  - `code_challenge`: `SHA-256` via `crypto.subtle.digest("SHA-256", ...)` codificado em Base64URL (`+` → `-`, `/` → `_`, remoção de `=`).
- **Prevenção de Race Condition no Refresh (Single-Flight Lock):**
  - `refreshing ??= requestRefresh().finally(() => { refreshing = null })` — múltiplas chamadas concorrentes que detectam expiração compartilham a **mesma Promise** de refresh. Isso é crítico porque o Spotify pode rotacionar `refresh_token` de uso único; dois refreshes simultâneos invalidariam a sessão.
- **Rotação Condicional de Refresh Token:**
  - `if (refresh_token)` atualiza o token armazenado; se a resposta não trouxer novo `refresh_token`, preserva o anterior.
- **Margem Proativa de Expiração:** `EXPIRY_MARGIN = 60 * 1000` (renova 60s antes de expirar).
- **Edge Case Crítico:** `MissingCodeVerifierError` quando o callback OAuth abre em contexto/aba/PWA diferente daquele que iniciou o login. **No Sleeve:** como armazenaremos o estado PKCE e o cofre de tokens criptografados no servidor (Next.js Route Handlers + cookies `HttpOnly` + tabela `spotify_tokens`), eliminamos a fragilidade de `localStorage` entre contextos (ex.: PWA iOS abrindo Safari).

### 1.2 Cliente Spotify & Limites de Batch (`src/spotify.ts`, `src/helpers.ts`, `src/components/data/*`)
- **Paginação máxima por endpoint:**
  - `/v1/me/playlists`: `limit=50`
  - `/v1/me/tracks` (Músicas Curtidas): `limit=50`
  - `/v1/playlists/{id}/tracks` (ou `/items` na API 2026): `limit=100`
  - `/v1/artists?ids=...`: `ARTIST_LIMIT = 50`
  - `/v1/albums?ids=...`: `ALBUM_LIMIT = 20`
  - `/v1/audio-features?ids=...`: `AUDIO_FEATURES_LIMIT = 100` (legado; no Sleeve substituído por ReccoBeats + import Exportify).
- **Edge Cases Reais nos Payloads Spotify:**
  - `item.track` pode vir `null` (faixas removidas do catálogo ou indisponíveis).
  - `playlist` na listagem pode conter elemento `null`.
  - Episódios de podcast vêm com formato de `Track`, mas sem `album.id` ou `audio_features` (retornam `null` nos endpoints em lote).
  - Faixas locais (`is_local: true`) possuem `album.id = null`, `album.uri = null`, `release_date = null`, `images = []` e `id = null`.
  - Músicas Curtidas (`/me/tracks`) não são uma playlist nativa — o Exportify sintetiza um objeto `LikedSongsPlaylist` (`id: "liked"`) para tratamento uniforme.
- **Resiliência & Bottleneck (`src/helpers.ts`):**
  - Fila com `maxConcurrent: 1` e controle `pageUnloading` (`pagehide`/`pageshow`) para não retentar nem reportar requisições abortadas ao sair da página.
  - Se uma conexão cair e esgotar `MAX_NETWORK_RETRIES = 5` (backoff exponencial `1000 * 2 ** retryCount`), requisições já enfileiradas antes da queda (`queuedAs <= queuedWhenConnectionLost`) falham rápido em cascata sem desperdiçar retentativas.
  - Em `401`, verifica se outra requisição concorrente já renovou o token (`storedToken !== accessToken`) antes de disparar `refreshAccessToken()`.

### 1.3 Schema de Exportação CSV & Fixtures de Erro (`src/components/PlaylistExporter.tsx`, `src/test/fixtures/spotify/documented/*`)
- **Fixtures Documentadas de Erro:**
  - `error-401.json`: `{ error: { status: 401, message: "The access token expired" } }`.
  - `error-429.json`: `{ error: { status: 429, message: "API rate limit exceeded" } }` com header `retry-after: "5"`. Exportify aplica `(retryAfter * 1000) + 1000` (buffer de 1s) e limita espera máxima a `MAX_RETRY_AFTER = 60` segundos (`MAX_RATE_LIMIT_RETRIES = 2`).
  - `error-503.json`: `{ error: { status: 503, message: "Service unavailable" } }` — retentado até `MAX_ERROR_RETRIES = 2` (para `502`, espera `3000ms` por instabilidade em playlists grandes).
  - `token-refresh-revoked.json`: HTTP `400` com `{ error: "invalid_grant", error_description: "Refresh token revoked" }` — dispara invalidação imediata de sessão (`SessionExpiredError`).
- **Schema CSV (Exportify base + Sleeve 25 colunas canônicas):**
  - O Exportify original concatena `TracksBaseData` (17 cols) + `added_by`, `added_at` (2 cols) + `Artist Genres` (1 col) + `AudioFeatures` (12 cols) + `Album Genres`, `Label`, `Copyrights` (3 cols), escapando vírgulas internas em nomes de artistas com `\\,` e aplicando aspas duplas RFC 4180 (`"` → `""`).
  - **Contrato adotado pelo Sleeve (`src/core/exportify/schema.ts`):** padronizamos o schema canônico de **25 colunas exatas** solicitadas para interoperabilidade bidirecional (exportação CSV/ZIP enriquecida + importação de backups do Exportify para hidratar `tracks_catalog`):
    1. `Track URI`
    2. `ISRC`
    3. `Track Name`
    4. `Album Name`
    5. `Artist Name(s)`
    6. `Release Date`
    7. `Duration (ms)`
    8. `Popularity`
    9. `Explicit`
    10. `Added By`
    11. `Added At`
    12. `Genres`
    13. `Record Label`
    14. `Danceability`
    15. `Energy`
    16. `Key`
    17. `Loudness`
    18. `Mode`
    19. `Speechiness`
    20. `Acousticness`
    21. `Instrumentalness`
    22. `Liveness`
    23. `Valence`
    24. `Tempo`
    25. `Time Signature`

---

## 2. `JMPerez/spotify-dedup`

### 2.1 Fetch Resiliente com `Retry-After` (`dedup/customFetch.ts`)
- Implementa `retryFetch(input, init)` com defaults: `times = 3`, `delay = 1000`, `backoff = 1.3`.
- **Regras de status:**
  - `429`: lê header `Retry-After` (segundos) e espera exatamente `retryAfter * 1000` (se ausente, usa `baseDelay * backoff ** (attempt - 1)`).
  - `400`: parseia erro Spotify e aborta **sem retry** (erro estrutural/payload inválido).
  - `401`: checa especificamente `spotifyError?.error.message === 'The access token expired'`; se positivo, aciona `TokenManager.refreshAccessToken(Expired)`, atualiza header `Authorization` e reexecuta imediatamente.
  - Sempre clona `response.clone()` ao inspecionar o JSON de erro para não consumir o body stream original.

### 2.2 Paginação Segura (`dedup/promiseForPages.ts`)
- Executa o request inicial, extrai `{ limit, total, offset, href }` e pré-calcula as páginas restantes (`Math.ceil((total - limit - offset) / limit)`).
- Resolve os thunks de página **sequencialmente** via `.reduce(...)` para evitar rajadas de `429` contra a API do Spotify e reportar progresso contínuo (`onProgressChanged(fulfilledPromises / promises.length)`).
- Aceita callback `onError(e) => boolean` permitindo decidir se uma página com falha interrompe o lote ou é tolerada.
- **Melhoria para o Sleeve:** em bibliotecas de 2.000–20.000+ faixas, além da paginação sequencial com cursor persistido no Supabase (`sync_jobs.cursor_offset`), adotamos o endpoint 2026 `/v1/playlists/{id}/items` e checkpointing a cada lote.

### 2.3 Cache por `snapshot_id` (`dedup/playlistCache.ts`)
- Armazena `snapshot_id -> SNAPSHOT_VERSION` para pular o reprocessamento de playlists inalteradas entre sessões.
- **No Sleeve:** elevamos esse conceito para o Postgres (`playlists.snapshot_id` + `last_synced_at`), invalidando caches de centróide acústico e priors semânticos apenas quando `snapshot_id` muda ou quando um `mutation_batch` do próprio usuário é aplicado.

### 2.4 Lógica de Deduplicação (`dedup/deduplicator.ts`)
- **Dois níveis de detecção:**
  1. `same-id`: `track.id` já visto no conjunto.
  2. `same-name-artist`: chave normalizada `${track.name}:${track.artists[0].name}`.toLowerCase() + diferença de duração `< 2000ms` (`Math.abs(duration - track.duration_ms) < 2000`). Isso captura a mesma música vinda de álbum vs. single/deluxe/compilação!
- **Remoção segura de playlists:**
  - Considera `track.linked_from ? track.linked_from.uri : track.uri` (Track Relinking do Spotify).
  - Ordena posições em **ordem decrescente** (`sort((a, b) => b - a)`) antes de enviar remoção em chunks de `100` (playlists) ou `50` (Saved Tracks), evitando deslocamento de índices durante deleções posicionais!

### 2.5 Auth Server-Side no Next.js (`app/api/auth/exchange/route.ts`, `app/api/auth/refresh/route.ts`, `src/auth/token/TokenManager.ts`)
- **Troca e Refresh em Route Handlers:** mantêm `SPOTIFY_CLIENT_SECRET` estritamente no servidor usando Basic Auth (`Base64(clientId:clientSecret)`), gravando `refresh_token` em cookie `HttpOnly`, `Secure`, `SameSite=Strict`, `maxAge=30d`.
- **Refresh preemptivo:** `TokenManager` agenda timer para `(expires_in - 60) * 1000` e dispara evento para sincronizar consumidores.
- **Evolução no Sleeve:** além de cookies `HttpOnly`, criptografamos `access_token` e `refresh_token` com AES-256-GCM em `spotify_tokens` (acessível apenas via `service_role`) para suportar jobs em background e retomada multi-dispositivo com segurança máxima.

---

## 3. `miraclx/freyr-js`

### 3.1 Fila Assíncrona com Controle de Concorrência (`src/async_queue.js`)
- Wrapper sobre `async.queue` com controle explícito de `concurrency`, suporte a `push` (FIFO), `unshift` (alta prioridade para retries, usado em `DeezerCore.#sendRequest` quando `retries.prior > 0`), `pause()`, `resume()`, `abort()` e pool de recursos (`provision()`).
- **Rate Limiter de Janela Deslizante no `DeezerCore` (`src/services/deezer.js`):**
  - Limita a `50` requisições por janela de `5000ms` (`validatorQueue` com `concurrency: 1`) e trata erro de cota da API JSON do Deezer (`error.code === 4 && error.message === 'Quota limit exceeded'`) re-enfileirando via `unshift` com até 5 tentativas.
- **No Sleeve:** reimplementamos em TypeScript puro (sem `async`/`bluebird`) um token-bucket + semáforo global coordenado via tabela `api_rate_limits` no Supabase para evitar colisões quando múltiplos usuários sincronizam ao mesmo tempo.

### 3.2 Normalização Textual (`src/text_utils.js`)
- `stripText(data)`: aplica `.normalize('NFD').replace(/\p{Diacritic}|[^\p{Letter} \p{Number}]/gu, '')`, colapsa espaços múltiplos em 1 espaço, converte para `toLowerCase()` e deduplica via `Set`.
- **Atenção crítica para scripts não-latinos (Cirílico, CJK, Árabe):**
  - O uso de propriedades Unicode (`\p{Letter}`, `\p{Number}`, `\p{Diacritic}`) preserva letras cirílicas, CJK e árabes intactas ao remover pontuação/diacríticos — diferente de regex ASCII ingênuas (`[^a-z0-9]`) que destruiriam títulos eslavos ou japoneses!
- `getWeight(a, b)`: calcula percentual de interseção por tokens completos (todas as palavras de um segmento `a` precisam existir em `b`) — útil para scoring de matching textual.

### 3.3 Estratégia Cross-Service Spotify ↔ Deezer ↔ Apple Music (`src/services/deezer.js`, `spotify.js`, `apple_music.js`)
- **Chave Primária Ouro:** **ISRC** (`track.external_ids.isrc`) — todos os três serviços expõem ISRC nos objetos de faixa. No Deezer, a busca direta por ISRC (`https://api.deezer.com/track/isrc:${isrc}`) resolve o `deezer_track_id` permanente com precisão determinística antes de cair em fallback textual (`artist:"..." track:"..."` + tolerância de duração `±2000ms`).
- **Normalização de Metadados Unificados:** `wrapTrackMeta` padroniza duração em `ms` (note que Deezer retorna `duration` em segundos → `* 1000`), `isrc`, `album_type` (detectando `Various Artists` / ID `0LyfQWJT6nXafLPZqxe9Of` como `compilation`), e `release_date` (Apple Music às vezes retorna `{ year, month, day }` em vez de string ISO).
- **Regra Crítica de Áudio do Deezer:** URLs `preview` retornadas pela API do Deezer contêm tokens assinados temporários que expiram! Portanto, `tracks_catalog` armazena **exclusivamente `deezer_track_id`** (permanente) e o Audio Engine resolve a URL fresca do preview sob demanda (com fallback para `itunes_preview_url`).

---

## 4. `suzuki3jp/PlaylistWizard`

### 4.1 Operações em Lote no Next.js (`apps/www/src/usecase/*`, `apps/api/src/usecase/playlist-actions/*`)
- Separação clara entre **Camada de UI/Hooks**, **Casos de Uso (`usecase/`)** e **Adaptadores de Provedor (`ProviderRepositoryType`)**, com tipagem explícita de sucesso/falha (`neverthrow` `Result<T, E>`).
- **Prevenção de navegação acidental (`use-navigation-guard`):** bloqueia fechamento/troca de rota enquanto mutações em lote estão em execução.
- **Jobs Assíncronos com Progresso em Tempo Real (`job-progress-provider.tsx`):** mantém snapshot inicial + stream de eventos (`Snapshot`, `JobUpdated`, `JobRemoved`) com backoff de reconexão `[1000, 2000, 4000]ms`. No Sleeve, substituímos WebSocket customizado por **Supabase Realtime** sobre `sync_jobs` + `mutation_batches`.
- **Operações Compostas:** deduplicação, merge, extract, copy e shuffle executam leitura completa → planejamento determinístico → aplicação em chunks com retry (`callWithRetries`).

### 4.2 Histórico de Operações & Undo (`apps/www/src/usecase/command/history.ts`, `command.ts`, `contexts/history.tsx`)
- Implementa o padrão **Command Pattern + Pilha de Undo (`CommandHistory`)**:
  - Cada operação em lote cria um `Command(jobs[])`.
  - Cada `Job` encapsula seu inverso exato (`AddPlaylistItemJob.undo()` chama `removePlaylistItem`; `RemovePlaylistItemJob.undo()` chama `addPlaylistItem`).
  - `Command.undo()` reverte os jobs em **ordem reversa** (`for (let i = this.jobs.length - 1; i >= 0; i--)`), garantindo consistência posicional.
  - `CommandHistory.addCommand()` descarta comandos posteriores ao `currentCommandIndex` (padrão clássico de pilha linear).
- **Evolução no Sleeve (`mutation_batches` + `StagingBar`):**
  - Em vez de executar cada clique imediatamente na API do Spotify e depender de `window.confirm`, o Sleeve **acumula alterações em staging** (estado leve no Zustand + persistência em `mutation_batches`), permite **Undo instantâneo em memória** antes do commit e grava `snapshots_before_json` antes de aplicar o lote — permitindo também reverter lotes já aplicados no Spotify com segurança.
