.PHONY: up down logs test web mobile simulate
up:
	docker compose up --build -d postgres api web
down:
	docker compose down
logs:
	docker compose logs -f api web
test:
	dotnet test apps/api/Simon.Fleet.sln
	pnpm typecheck
web:
	pnpm --filter @simon/web dev
mobile:
	pnpm --filter @simon/mobile start
simulate:
	docker compose --profile demo up --build simulator
