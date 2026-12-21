#!/bin/zsh
set -eu
cd -- "${0:A:h}"
echo "Primera instalación de Swipe Fotos en este Mac"
echo "Se copiará la app a ~/Applications/Swipe Fotos y se registrará el complemento de Chrome."
read "answer?Pulsa Intro para instalar o escribe salir para cancelar. "
[[ -z "$answer" ]] || exit 0
/usr/bin/python3 -I -B native/setup.py
