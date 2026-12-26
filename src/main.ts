import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import { platform } from './services/platform'
import './style.css'

void platform.requestPersistentStorage()

createApp(App).use(createPinia()).use(router).mount('#app')
