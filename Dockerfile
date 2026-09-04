FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    BUDGET_DATA_DIR=/data

WORKDIR /app

COPY pyproject.toml ./
COPY budget_app ./budget_app

RUN pip install . \
    && useradd --create-home --uid 10001 budgeto \
    && mkdir /data \
    && chown budgeto:budgeto /data

USER budgeto

EXPOSE 8765
VOLUME ["/data"]

CMD ["budgeto", "--host", "0.0.0.0", "--port", "8765"]
