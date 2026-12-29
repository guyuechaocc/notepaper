import { createApp } from 'vue'
import App from './App.vue'
import FloatingApp from './FloatingApp.vue'
import JiraWindowApp from './JiraWindowApp.vue'
import './styles/main.css'

const mode = new URLSearchParams(window.location.search).get('mode')
const isFloating = mode === 'floating'
const isJiraWindow = mode === 'jira-window'
if (isFloating || isJiraWindow) {
  document.documentElement.classList.add('floating-mode')
}

createApp(isJiraWindow ? JiraWindowApp : isFloating ? FloatingApp : App).mount('#app')
