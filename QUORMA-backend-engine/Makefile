# Python: python3 on Linux/macOS, python on Windows. Override with `make PYTHON=py ...`
PYTHON ?= $(shell command -v python3 2>/dev/null || command -v python 2>/dev/null || echo python)

# The engine version is the version of the root pom (EngineVersion reads it at build time): an engine image is tagged with it.
# The first <version> of pom.xml is the project's own (it has no <parent>).
ENGINE_VERSION := $(shell grep -m1 '<version>' pom.xml | sed 's:.*<version>\(.*\)</version>.*:\1:')
export ENGINE_VERSION

.PHONY: validate engine-test test engine-version engine-image up db-dump db-restore

# Validate the data in data/sets and data/metadata (no Docker needed)
validate:
	$(PYTHON) data/validate.py data

# Engine unit tests only (fast, no Docker needed)
engine-test:
	mvn -pl game-engine test

# Every test of every module. The backend's integration tests need Docker running (they are skipped without it)
test:
	mvn test

# Prints the engine version, the tag of the engine image
engine-version:
	@echo $(ENGINE_VERSION)

# Builds the engine image tagged with the engine version (the build refuses a tag that is not the version the engine reports)
engine-image:
	docker build -f engine-service/Dockerfile --build-arg ENGINE_VERSION=$(ENGINE_VERSION) -t ghcr.io/levagsea-project/quorma-engine:$(ENGINE_VERSION) .

# The whole stack with the engine image tagged with the engine version
up:
	docker compose up --build

# The database, optional (tools/db/quorma_db.py; without make: python tools/db/quorma_db.py <command>, on Windows too).
# Plain SQL dump into db-export/
db-dump:
	$(PYTHON) tools/db/quorma_db.py dump

# Replace the database with a dump: make db-restore FILE=db-export/quorma-....sql
db-restore:
	$(PYTHON) tools/db/quorma_db.py restore $(FILE) --yes
