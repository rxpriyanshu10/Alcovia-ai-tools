import { createApp } from './app.ts'

const port = Number(process.env.PORT ?? 3000)
createApp().listen(port, () => console.log('Alcovia tools listening on port ' + port))
