# The website: build it first (npm run build in web/), then, from the project's folder: docker build -f web/Dockerfile .
FROM nginx:1.29-alpine
COPY web/nginx.conf /etc/nginx/conf.d/default.conf
COPY site /usr/share/nginx/html
HEALTHCHECK --interval=30s --timeout=4s --start-interval=1s --start-period=10s CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
