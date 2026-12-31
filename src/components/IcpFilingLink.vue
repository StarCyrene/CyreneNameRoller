<template>
  <a
    class="icp-filing"
    :href="filingUrl"
    target="_blank"
    rel="noopener noreferrer"
    translate="no"
    @click="openInClient"
  >渝ICP备2026035663号-1</a>
</template>

<script setup>
import { isTauri, tauriAPI } from '../utils/tauriAPI.js'

const filingUrl = 'https://beian.miit.gov.cn/'

function openInClient(event) {
  if (!isTauri()) return
  event.preventDefault()
  void tauriAPI.openExternal(filingUrl)
}
</script>

<style scoped>
.icp-filing {
  display: inline-block;
  font-size: 12px;
  line-height: 24px;
  white-space: nowrap;
}
.icp-filing:hover,
.icp-filing:focus-visible {
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
