import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './styles/global.css'
import './styles/themes/base.css'
import './styles/themes/dark.css'
import './styles/themes/light.css'

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')
