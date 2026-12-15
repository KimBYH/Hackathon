# FastAPI AI 서버
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

# 서버 코드 모듈. 새 .py 모듈을 만들면 여기에도 추가한다 (빠지면 컨테이너가 시작하자마자 꺼진다)
COPY main.py gemini_client.py image_client.py schemas.py ./
COPY prompts ./prompts

# root가 아닌 사용자로 실행
RUN useradd --create-home --uid 10001 app
USER app

EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health', timeout=2)"

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
