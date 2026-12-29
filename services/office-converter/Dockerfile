# The Office converter (#3889): LibreOffice behind one route, on its own small
# Cloud Run service. Build context: this folder.
FROM ubuntu:24.04@sha256:541f4bc68ba6724c7bbf055e3f8e9fd1be134f690a5521a22e7904249ed82f09
# The free fonts drawn to the same widths as Office's own: Carlito for Calibri,
# Caladea for Cambria, Liberation for Arial, Times New Roman and Courier New.
# With other widths, lines break and pages fall in different places.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    libreoffice-writer-nogui libreoffice-calc-nogui libreoffice-impress-nogui python3-uno \
    fonts-crosextra-carlito fonts-crosextra-caladea fonts-liberation fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/*
# A conversion runs as nobody (server.py), and nothing here lets nobody become root.
RUN find / -xdev -type f -perm /6000 -exec chmod a-s {} +
WORKDIR /app
COPY convert.py server.py ./
ENV PYTHONDONTWRITEBYTECODE=1
EXPOSE 8080
CMD ["python3", "server.py"]
