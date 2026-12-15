.DEFAULT_GOAL := help
.PHONY: help install start test web api

help:
	@echo "Usage: make <target>"
	@echo ""
	@echo "  install  Install dependencies (npm install)"
	@echo "  start    Run npm start"
	@echo "  test     Run the test suite (npm test)"
	@echo "  web      Serve the web folder (npm run web)"
	@echo "  api      Run the local API server (npm run server)"

install:
	npm install

start:
	npm start

test:
	npm test

web:
	npm run web

api:
	npm run server
