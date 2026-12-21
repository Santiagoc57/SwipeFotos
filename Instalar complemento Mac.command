#!/bin/zsh
set -eu
cd -- "${0:A:h}"
echo "Swipe Fotos · Complemento opcional para Chrome en Mac"
echo "Deja esta carpeta en su ubicación definitiva antes de registrarla."
echo "Se registrará el puente local y se instalará el módulo multimedia disponible."
echo "Carpeta de la extensión: $PWD/extension"
read "answer?Pulsa Intro para continuar o escribe salir para cancelar. "
[[ -z "$answer" ]] || exit 0
/usr/bin/python3 -I native/install.py
echo "Para comprobarlo, abre Google Fotos en Chrome y entra en Guía inicial."
