// ============================================================
// Blog 客户端脚本（原生 JS，构建时以字符串写入 assets/js/app.js）
// ============================================================

export const BLOG_CLIENT_JS = String.raw`(function () {
  'use strict'
  var root = document.documentElement
  var STORAGE_KEY = 'alhagi-blog-theme'

  function storedTheme() {
    try {
      var value = localStorage.getItem(STORAGE_KEY)
      return value === 'dark' || value === 'light' ? value : null
    } catch (error) {
      return null
    }
  }

  function systemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }

  function effectiveTheme() {
    var fixed = root.getAttribute('data-theme')
    return fixed === 'dark' || fixed === 'light' ? fixed : systemTheme()
  }

  var saved = storedTheme()
  if (saved) root.setAttribute('data-theme', saved)

  var themeToggle = document.querySelector('.theme-toggle')
  if (themeToggle) {
    var syncLabel = function () {
      themeToggle.setAttribute('aria-label', effectiveTheme() === 'dark' ? '切换到浅色主题' : '切换到深色主题')
    }
    syncLabel()
    themeToggle.addEventListener('click', function () {
      var next = effectiveTheme() === 'dark' ? 'light' : 'dark'
      root.setAttribute('data-theme', next)
      try { localStorage.setItem(STORAGE_KEY, next) } catch (error) { /* ignore */ }
      syncLabel()
    })
  }

  // 站外链接交给系统浏览器；站内链接保持相对路由。
  document.querySelectorAll('a[href]').forEach(function (link) {
    var href = link.getAttribute('href') || ''
    if (/^https?:\/\//i.test(href)) {
      link.setAttribute('target', '_blank')
      link.setAttribute('rel', 'noopener noreferrer')
    }
  })

  var header = document.getElementById('site-header')
  var menuToggle = document.querySelector('[data-menu-toggle]')
  if (header && menuToggle) {
    var closeMenu = function () {
      header.classList.remove('menu-open')
      menuToggle.setAttribute('aria-expanded', 'false')
    }
    menuToggle.addEventListener('click', function (event) {
      event.stopPropagation()
      var open = header.classList.toggle('menu-open')
      menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false')
    })
    document.addEventListener('click', function (event) {
      if (header.classList.contains('menu-open') && !header.contains(event.target)) closeMenu()
    })
    header.querySelectorAll('.nav-link').forEach(function (link) {
      link.addEventListener('click', closeMenu)
    })
  }

  var backToTop = document.querySelector('.back-to-top')
  if (backToTop) {
    var toggleBackToTop = function () {
      backToTop.classList.toggle('show', window.scrollY > 420)
    }
    window.addEventListener('scroll', toggleBackToTop, { passive: true })
    toggleBackToTop()
    backToTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    })
  }

  document.querySelectorAll('.post-content pre').forEach(function (pre) {
    var code = pre.querySelector('code')
    if (!code) return
    var bar = document.createElement('div')
    bar.className = 'code-toolbar'
    var language = document.createElement('span')
    var match = /(?:^|\s)language-([\w+#.-]+)/.exec(code.className)
    language.textContent = match ? match[1] : 'text'
    var button = document.createElement('button')
    button.type = 'button'
    button.className = 'code-copy'
    button.textContent = '复制'
    var restore = function () {
      window.setTimeout(function () { button.textContent = '复制' }, 1400)
    }
    var copyFallback = function () {
      try {
        var area = document.createElement('textarea')
        area.value = code.innerText
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        document.execCommand('copy')
        document.body.removeChild(area)
        button.textContent = '已复制'
      } catch (error) {
        button.textContent = '复制失败'
      }
      restore()
    }
    button.addEventListener('click', function () {
      var text = code.innerText
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          button.textContent = '已复制'
          restore()
        }, copyFallback)
      } else {
        copyFallback()
      }
    })
    bar.appendChild(language)
    bar.appendChild(button)
    pre.insertBefore(bar, pre.firstChild)
  })

  var tocLinks = Array.prototype.slice.call(document.querySelectorAll('[data-toc-target]'))
  if (tocLinks.length > 0) {
    var linkById = {}
    tocLinks.forEach(function (link) {
      var id = link.getAttribute('data-toc-target')
      try { id = decodeURIComponent(id) } catch (error) { /* ignore */ }
      if (id) linkById[id] = link
    })
    var headings = Array.prototype.slice.call(
      document.querySelectorAll('.post-content h2[id], .post-content h3[id]')
    )
    var scheduled = false
    var updateActive = function () {
      scheduled = false
      var threshold = window.scrollY + 120
      var current = null
      for (var index = 0; index < headings.length; index += 1) {
        if (headings[index].offsetTop <= threshold) current = headings[index]
        else break
      }
      tocLinks.forEach(function (link) { link.classList.remove('active') })
      if (current && linkById[current.id]) linkById[current.id].classList.add('active')
    }
    window.addEventListener('scroll', function () {
      if (scheduled) return
      scheduled = true
      window.requestAnimationFrame(updateActive)
    }, { passive: true })
    updateActive()
  }

  var contentImages = Array.prototype.slice.call(document.querySelectorAll('.post-content img'))
  if (contentImages.length > 0) {
    var lightbox = document.createElement('div')
    lightbox.className = 'lightbox'
    lightbox.setAttribute('role', 'dialog')
    lightbox.setAttribute('aria-modal', 'true')
    lightbox.setAttribute('aria-label', '图片预览')
    var lightboxImage = document.createElement('img')
    lightboxImage.alt = ''
    var hint = document.createElement('div')
    hint.className = 'lightbox-hint'
    hint.textContent = '点击任意位置或按 Esc 关闭'
    lightbox.appendChild(lightboxImage)
    lightbox.appendChild(hint)
    document.body.appendChild(lightbox)

    var closeLightbox = function () {
      lightbox.classList.remove('open')
      lightboxImage.removeAttribute('src')
    }
    contentImages.forEach(function (image) {
      image.addEventListener('click', function (event) {
        event.preventDefault()
        lightboxImage.src = image.currentSrc || image.src
        lightboxImage.alt = image.alt || ''
        lightbox.classList.add('open')
      })
    })
    lightbox.addEventListener('click', closeLightbox)
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && lightbox.classList.contains('open')) closeLightbox()
    })
  }
})()
`
