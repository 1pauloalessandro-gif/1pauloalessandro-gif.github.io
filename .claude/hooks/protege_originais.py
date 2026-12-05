"""Hook PreToolUse: os arquivos originais nunca podem ser alterados.

Protege toda pasta listada em PROTEGIDAS. Nos comandos de terminal que citam
uma delas, só passa o que está na lista de permitidos (leitura, cópia sem
sobrescrever e o script de otimização lendo dela). Saída 2 = bloqueado.
"""
import json
import re
import shlex
import sys

# trecho do caminho de cada pasta de originais, em minúsculas
PROTEGIDAS = ["fotos-originais", "digital/projeto - trabalhadores"]


def normaliza(texto):
    return texto.replace("\\", "/").lower()


def protegido(texto):
    return any(p in normaliza(texto) for p in PROTEGIDAS)


def comando_permitido(ferramenta, comando):
    c = comando.strip().replace("\\", "/")
    if re.search(r"[;&|<>`$\r\n(){}]", c):
        return False  # sem encadear, redirecionar ou expandir variáveis
    if ferramenta == "PowerShell":
        return re.match(r"(?i)(get-childitem|get-item|get-filehash)\s", c) is not None
    partes = shlex.split(c)
    if not partes:
        return False
    if partes[0] in ("ls", "du", "stat", "sha256sum", "md5sum"):
        return True
    if partes[:2] == ["mkdir", "-p"]:
        return True
    if partes[:2] == ["cp", "-n"]:  # copia, mas nunca sobrescreve
        resto = partes[2:]
        if resto[:1] == ["-r"]:
            resto = resto[1:]
        return len(resto) >= 2 and not any(a.startswith("-") for a in resto)
    if partes[0] == "python":
        args = partes[1:]
        if args[:1] == ["-I"]:
            args = args[1:]
        # otimizar.py <origem> <saida>: a saída não pode ser protegida
        return (len(args) >= 3
                and args[0].endswith(".claude/skills/otimizar-imagens/otimizar.py")
                and not protegido(args[2]))
    return False


def motivo_bloqueio(dados):
    ferramenta = dados.get("tool_name", "")
    entrada = dados.get("tool_input", {})
    if ferramenta in ("Bash", "PowerShell"):
        comando = entrada.get("command", "")
        if protegido(comando) and not comando_permitido(ferramenta, comando):
            return "comando não permitido sobre a pasta de originais"
    else:
        caminho = entrada.get("file_path") or entrada.get("notebook_path") or ""
        if protegido(caminho):
            return "escrita ou edição em arquivo original"
    return None


def main():
    try:
        motivo = motivo_bloqueio(json.loads(sys.stdin.buffer.read().decode("utf-8")))
    except Exception as erro:  # na dúvida, bloqueia
        motivo = "não foi possível verificar a ação (%s)" % erro
    if motivo:
        sys.stderr.buffer.write((
            "BLOQUEADO: %s. Os originais nunca devem ser alterados. "
            "Trabalhe em uma cópia fora dessa pasta. Para copiar para ela, use "
            "'cp -n origem destino'.\n" % motivo).encode("utf-8"))
        sys.exit(2)


if __name__ == "__main__":
    main()
