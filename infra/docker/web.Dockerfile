FROM node:22-alpine
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-workspace.yaml ./
COPY packages/ packages/
COPY apps/web/ apps/web/
RUN pnpm install --no-frozen-lockfile
RUN pnpm --filter @simon/web build
EXPOSE 3000
CMD ["pnpm", "--filter", "@simon/web", "start"]
