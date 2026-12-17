/* global SwaggerUIBundle */
const reset = document.querySelector('#reset')
const statusText = document.querySelector('#status')
reset.addEventListener('click', async () => {
  reset.disabled = true
  try {
    const response = await fetch('/reset', { method: 'POST' })
    const result = await response.json()
    if (!result.ok) {
      statusText.textContent = result.error.message
      return
    }
    sessionStorage.setItem('restored', 'yes')
    history.replaceState(null, '', location.pathname)
    location.reload()
  } catch {
    statusText.textContent = 'Unable to verify reset. Check your connection.'
  } finally {
    reset.disabled = false
  }
})
if (sessionStorage.getItem('restored')) {
  statusText.textContent = 'Original data restored.'
  sessionStorage.removeItem('restored')
}
SwaggerUIBundle({
  url: '/openapi.json',
  dom_id: '#swagger-ui',
  deepLinking: true,
  tryItOutEnabled: true,
  docExpansion: 'list',
  displayRequestDuration: true,
  defaultModelsExpandDepth: -1,
  defaultModelExpandDepth: 1,
  showExtensions: false,
  validatorUrl: null,
  queryConfigEnabled: false,
  supportedSubmitMethods: ['get', 'post'],
})

// Swagger handles an initial deep link. An in-page jump also needs to open
// the operation when the page has already loaded.
for (const link of document.querySelectorAll('.guide a')) {
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    const [, tag, name] = link.hash.split('/')
    const operation = document.getElementById('operations-' + tag + '-' + name)
    if (!operation) {
      history.replaceState(null, '', link.hash)
      location.reload()
      return
    }
    if (!operation.classList.contains('is-open')) {
      operation.querySelector('.opblock-summary-control').click()
    }
    operation.scrollIntoView({ block: 'start' })
  })
}
