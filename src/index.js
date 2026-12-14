import app from './app.js'
import { PORT } from './config.js'

app.listen(PORT, '0.0.0.0', () => {
    console.log('El servidor esta escuchando por el puerto:', PORT)
})