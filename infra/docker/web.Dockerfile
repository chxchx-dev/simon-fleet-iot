FROM node:22-alpine
WORKDIR /repo
RUN corepack enable
# Manifiestos primero para cachear la instalación; mobile se copia solo porque
# el lockfile del workspace lo incluye (frozen install exige manifiestos coherentes).
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY packages/contracts/package.json packages/contracts/
COPY packages/api-client/package.json packages/api-client/
COPY packages/realtime/package.json packages/realtime/
RUN pnpm install --frozen-lockfile --filter "@simon/web..."
COPY packages/ packages/
COPY apps/web/ apps/web/
# NEXT_PUBLIC_* se incrusta en el bundle durante el build.
ARG NEXT_PUBLIC_API_URL=http://localhost:8080
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN pnpm --filter @simon/web build
EXPOSE 3000
CMD ["pnpm", "--filter", "@simon/web", "start"]
