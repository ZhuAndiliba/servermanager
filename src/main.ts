import { createApp } from 'vue'
import App from './App.vue'
import { router } from './router'
import './styles.css'
import { initAppearance } from './composables/useAppearance'

initAppearance()
createApp(App).use(router).mount('#app')
