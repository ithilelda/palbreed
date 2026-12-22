import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import i18n, { initI18n } from './i18n'
import './style.css'

const app = createApp(App)

app.use(createPinia())
app.use(router)

initI18n().then(() => {
  app.use(i18n)
  app.mount('#app')
})
