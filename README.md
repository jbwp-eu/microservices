# GitTix

GitTix is a fan to fan ticket exchange built as independent Node.js/TypeScript services. The services own their MongoDB databases and exchange projections and lifecycle changes over NATS JetStream. Reservation expiry is queued in Redis with BullMQ. The web client is a Next.js 16 App Router app.

## Run from Visual Studio Code

Requirements: Node.js 22, npm, Docker Desktop, and Visual Studio Code. Open this folder in VS Code. In the integrated terminal:

1. Run `npm run setup` from the repository root. This installs the root monorepo dependencies and the client-local Next.js/Tailwind dependencies.
2. Copy `.env.example` to `.env`. Set a long random `JWT_KEY`, a Stripe test secret in `STRIPE_SECRET`, and its publishable key in `STRIPE_PUBLISHABLE_KEY`. Never commit `.env` or Stripe keys.
3. Press F5 and choose **GitTix: Local stack**. The prelaunch task starts four independent MongoDB instances, NATS JetStream and Redis, waits for them, builds the shared code and creates local streams; the compound launches the APIs, expiration worker and Next.js client.
4. Open `http://localhost:3000`. Next.js proxies same-origin `/api/...` requests to local API ports 3001–3004.

API processes expect `PORT`, `JWT_KEY`, one service-specific Mongo variable (`AUTH_MONGO_URI`, `TICKETS_MONGO_URI`, `ORDERS_MONGO_URI`, `PAYMENTS_MONGO_URI`), and `NATS_URL`. Expiration expects `NATS_URL` and `REDIS_URL`. The database URLs and local ports are in the launch configuration. Alternatively run `npm run dev:infra`, then `npm run build:common && npm run register:common` once; start each `npm run dev:<service>` plus `npm run dev:client` in separate terminals.

## Build and tests

`npm run build` builds the common TypeScript package, each API, the workers and the Next.js client. `npm test` runs each API test suite in order. The API suites use Jest, Supertest and mongodb-memory-server with `NODE_ENV=test`. The MongoDB memory server downloads its MongoDB binary on first use.

## Services and events

- `auth` stores users and issues a JWT in the unsigned, HTTP-only `session` cookie.
- `tickets` owns ticket listings and consumes `order.created` / `order.cancelled`.
- `orders` owns reservations and consumes ticket and payment/expiration events.
- `payments` owns payment records, consumes order lifecycle events and creates confirmed Stripe PaymentIntents.
- `expiration` uses Redis-backed delayed jobs to publish `expiration.complete`.
- `streams` creates the `TICKETS`, `ORDERS`, `EXPIRATION`, and `PAYMENTS` JetStream streams.
- `common` contains errors, Express middleware, event contracts, and JetStream helpers. The root build copies its compiled package to `node_modules/@twoja-nazwa/common` without a Windows symlink, so the monorepo installs and builds in Windows environments without Developer Mode.

Events use `ticket.created`, `ticket.updated`, `order.created`, `order.cancelled`, `expiration.complete`, and `payment.created`. Consumers acknowledge only after handlers finish; failed messages are negatively acknowledged for redelivery. Each MongoDB service has its own Kubernetes Deployment and Service.

## Kubernetes and delivery

- `k8s/infra` contains four MongoDB deployments, NATS 2 with JetStream (ephemeral disk), and Redis.
- `k8s/infra-dev` contains the HTTP ingress for `ticketing.dev`.
- `k8s/infra-prod` contains the production ingress and HTTP-01 Issuer. Install ingress-nginx and cert-manager separately as a cluster administrator. Replace `ticketing.example.com` and the ACME email before deploying. Only the site hostname is in the TLS certificate; add a NATS monitor host only after its DNS exists.
- `k8s/services` contains app deployments and the stream setup Job. The Job is immutable; deployment automation deletes it before recreating it with a new image.
- `skaffold.yaml` provides a `local` profile, pushes development images, syncs source files and applies infra, dev ingress and services. Log Docker into Docker Hub, create the `jwt-secret` and `stripe-secret` Kubernetes Secrets, then run `skaffold dev -p local --default-repo=YOUR_DOCKERHUB_USERNAME`; point `ticketing.dev` to the ingress address. Replace the placeholder username with your Docker Hub account. The Skaffold default repository ensures development images are pushed under your account.
- GitHub Actions build and push `<DOCKER_USERNAME>/<service>:<git-sha>` and `:latest`, then apply each service manifest and pin its Deployment to the SHA image. The infrastructure workflow applies only infra and production ingress resources, so it cannot reset application image tags.

The repository is initialized on branch `main`. Add your GitHub remote, create the initial commit, then push `main` to enable the workflows. For GitHub Actions, configure `DOCKER_USERNAME`, `DOCKER_PASSWORD`, and `GCP_SA_KEY`. The GKE service account needs the Container Developer role and the required Kubernetes permissions. Configure cluster `gittix` in `us-central1` in workflows if your GKE location differs. Create Kubernetes secrets out of band: `jwt-secret` with key `JWT_KEY`, and `stripe-secret` with keys `STRIPE_SECRET` and `STRIPE_PUBLISHABLE_KEY`. Use `kubectl create secret generic jwt-secret --from-literal=JWT_KEY=<random-value>` and `kubectl create secret generic stripe-secret --from-literal=STRIPE_SECRET=<test-secret> --from-literal=STRIPE_PUBLISHABLE_KEY=<test-publishable-key>` after substituting local values; keep the values out of the repository. Cert-manager installation is intentionally not automated with the GitHub service account.

The local stream Job setup runs after NATS becomes available. The production stream workflow deletes the old Job before reapplying its updated immutable template. No credentials or service-account JSON belong in source control.
