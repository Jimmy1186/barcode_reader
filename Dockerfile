
FROM node:20

WORKDIR /app

COPY package*.json ./

RUN yarn install --production=true

EXPOSE 8899

COPY ./charge-station-core .


