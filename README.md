# JMF · Disciplina Comercial Inmobiliaria

Dashboard personal de Jesús Martín para registrar actividad inmobiliaria, visualizar procesos comerciales y sostener hábitos de autodisciplina y autocontrol.

## Funcionalidades

- Registro compartido de actividades desde distintos equipos.
- Lectura y registro directo en la base `🗨️ TOUCHES` de Notion.
- Métricas de conversaciones, seguimientos y bloques de foco.
- Visualización del ritmo por hoy, semana, mes o trimestre.
- Diez charts de desglose por cada opción del campo `TIPO` de `TOUCHES`.
- Embudos y próximas acciones.
- Acceso independiente protegido por una clave propia.
- Diseño responsive con identidad visual de Jesús Martín Frade.

## Desarrollo local

Requiere Node.js 22.13 o superior.

```bash
npm install
npm run dev
```

Validación completa:

```bash
npm test
```

## Configuración

La actividad comercial se consulta y se registra directamente en la base `🗨️ TOUCHES` de Notion. Las credenciales se configuran únicamente como secretos del entorno de producción:

- `NOTION_API_KEY`: integración privada de Notion.
- `DASHBOARD_ACCESS_CODE`: clave de acceso independiente.

Ninguna credencial debe guardarse en el repositorio.

## Sitio

[Abrir el Centro de Disciplina Comercial](https://jesus-martin-disciplina.jesusmartinfrade.chatgpt.site/)

Jesús Martín · Agente Inmobiliario · 11-36587881
