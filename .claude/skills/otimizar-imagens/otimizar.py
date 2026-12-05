"""Gera versões web das fotos de uma pasta. Nunca altera os originais.

Uso: python otimizar.py <pasta_originais> <pasta_saida> [--qualidade 82]

Para cada foto cria: nome.webp (2400 px no lado maior), nome-1600.webp e
nome-800.webp. Nunca amplia. Mantém o perfil de cor e remove o restante
dos metadados (EXIF/GPS).
"""
import argparse
import math
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageOps, ImageStat

TAMANHOS = {2400: "", 1600: "-1600", 800: "-800"}  # lado maior: sufixo
EXTENSOES = {".webp", ".jpg", ".jpeg", ".png", ".tif", ".tiff"}


def psnr(a, b):
    """Fidelidade da compressão (dB) contra a redução sem compressão."""
    rms = ImageStat.Stat(ImageChops.difference(a, b)).rms
    mse = sum(v * v for v in rms) / len(rms)
    return 99.0 if mse == 0 else 10 * math.log10(255 * 255 / mse)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("origem", type=Path)
    p.add_argument("saida", type=Path)
    p.add_argument("--qualidade", type=int, default=82)
    args = p.parse_args()

    origem, saida = args.origem.resolve(), args.saida.resolve()
    if saida == origem:
        sys.exit("A pasta de saída precisa ser diferente da pasta dos originais.")
    fotos = sorted(f for f in origem.iterdir() if f.suffix.lower() in EXTENSOES)
    if not fotos:
        sys.exit("Nenhuma foto encontrada em %s" % origem)
    if len({f.stem.lower() for f in fotos}) != len(fotos):
        sys.exit("Há fotos com o mesmo nome e extensões diferentes.")
    saida.mkdir(parents=True, exist_ok=True)
    if any(saida.iterdir()):
        sys.exit("A pasta de saída precisa estar vazia.")

    antes = 0
    totais = dict.fromkeys(TAMANHOS, 0)
    piores = dict.fromkeys(TAMANHOS, 99.0)
    for foto in fotos:
        antes += foto.stat().st_size
        with Image.open(foto) as bruta:
            perfil = bruta.info.get("icc_profile")
            img = ImageOps.exif_transpose(bruta).convert("RGB")
        for lado, sufixo in TAMANHOS.items():
            red = img.copy()
            red.thumbnail((lado, lado), Image.Resampling.LANCZOS)
            destino = saida / (foto.stem + sufixo + ".webp")
            red.save(destino, "WEBP", quality=args.qualidade, method=6,
                     icc_profile=perfil)
            totais[lado] += destino.stat().st_size
            with Image.open(destino) as gerada:
                piores[lado] = min(piores[lado], psnr(red, gerada.convert("RGB")))

    print("%d fotos, qualidade %d" % (len(fotos), args.qualidade))
    print("originais: %.1f MB" % (antes / 1e6))
    for lado in TAMANHOS:
        print("%d px: total %.2f MB, média %d KB, pior PSNR %.1f dB"
              % (lado, totais[lado] / 1e6, totais[lado] / len(fotos) / 1e3,
                 piores[lado]))


if __name__ == "__main__":
    main()
