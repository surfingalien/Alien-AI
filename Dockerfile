FROM node:20-bookworm-slim

WORKDIR /app

RUN apt-get update && apt-get install -y \
  python3 \
  make \
  g++ \
  && rm -rf /var/lib/apt/lists/*

COPY . .

RUN npm install

RUN npm run build

RUN mkdir -p /app/data

EXPOSE 8787

CMD ["npm", "start"]
