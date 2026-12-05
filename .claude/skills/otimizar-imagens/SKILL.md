---
name: otimizar-imagens
description: Reduz o peso das fotos de uma série do site sem perda visível de qualidade. Use ao adicionar fotos em images/uploads, ao criar uma série nova, ou quando o pedido for diminuir, otimizar ou comprimir imagens.
---

# Otimizar imagens do site

Referência: https://web.dev/learn/performance/image-performance?hl=pt-br

## Princípios

- Servir a imagem no tamanho em que é exibida, vezes a densidade da tela (DPR).
  Acima de DPR 2 o ganho quase não é percebido (artigo).
- Várias versões com `srcset` (descritores `w`) e `sizes`; sem `sizes` não funciona.
- Fotografia usa compressão com perda. O artigo não fixa um número de qualidade:
  82 é a escolha deste projeto e deve ser conferida visualmente.
- `loading="lazy"` no que está fora da primeira tela, `width` e `height` no `<img>`.

## Tamanhos do projeto (lado maior)

| Arquivo          | Onde aparece                              |
|------------------|-------------------------------------------|
| `nome-800.webp`  | grade da série                            |
| `nome-1600.webp` | capa na home, telas pequenas e densas     |
| `nome.webp`      | 2400 px: tela cheia                       |

Se o layout em `styles.css` mudar, recalcular estes tamanhos.

## Passos

1. Confirmar qual pasta de `images/uploads/` será tratada.
2. Testar numa pasta temporária vazia, fora do repositório:
   `python .claude/skills/otimizar-imagens/otimizar.py "<pasta>" "<temporaria>"`
3. Comparar a 100% ao menos 3 fotos (rostos, folhagem, céu) com o original.
4. Mostrar ao usuário os pesos antes e depois e **esperar a aprovação**.
5. Copiar os originais para fora do repositório
   (`Documents/Fotos-originais/<serie>/`) e conferir quantidade e tamanho.
   Eles são necessários para impressão.
6. Só então substituir as fotos da pasta pelas versões geradas. O nome
   principal se mantém, então os JSON em `content/series/` não mudam
   (se a origem não for `.webp`, atualizar os caminhos).
7. Em `data.js`, usar `srcset`/`sizes` na grade e na capa, com `nome.webp` na
   tela cheia. Fotos enviadas pelo `/admin` não têm as versões menores: o
   código precisa cair em `nome.webp` quando elas não existirem.
   Atenção: o descritor `w` é a largura real (numa foto vertical de 800 px de
   altura ela é menor que 800).
8. Testar no navegador (computador e celular) e conferir na rede quais
   arquivos foram baixados.
9. Commit e push apenas se o usuário pedir.

## Cuidados

- **Nunca alterar um arquivo original.** O hook `.claude/hooks/protege_originais.py`
  bloqueia mudanças em `Fotos-originais/`; copiar para lá só com `cp -n`.
  Não contornar o bloqueio. Outra pasta de originais entra em `PROTEGIDAS`.
- Nunca sobrescrever o único exemplar de uma foto.
- Não recomprimir uma imagem já otimizada: cada rodada perde qualidade.
- Se houver o JPEG exportado do editor, partir dele em vez do WebP.
