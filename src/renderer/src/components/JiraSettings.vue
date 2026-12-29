<script setup lang="ts">
import { ref } from 'vue'
import type { JiraPublicConfig } from '@shared/types'
import { DEFAULT_JIRA_JQL } from '@shared/types'
import { friendlyError } from '../lib/errors'
import BaseIcon from './BaseIcon.vue'

const props = defineProps<{
  config: JiraPublicConfig
}>()

const emit = defineEmits<{
  saved: [config: JiraPublicConfig]
  cleared: []
}>()

type StatusTone = 'ok' | 'error' | 'muted'

const baseUrl = ref(props.config.baseUrl)
const email = ref(props.config.email)
const token = ref('')
const jql = ref(props.config.jql)

const saving = ref(false)
const clearing = ref(false)
const status = ref<{ tone: StatusTone; text: string } | null>(null)

async function save(): Promise<void> {
  if (saving.value) return
  saving.value = true
  status.value = null

  let saved: JiraPublicConfig
  try {
    saved = await window.api.integrations.saveJira({
      baseUrl: baseUrl.value,
      email: email.value,
      token: token.value.trim() || undefined,
      jql: jql.value
    })
  } catch (err) {
    status.value = { tone: 'error', text: friendlyError(err, '保存 Jira 配置失败') }
    saving.value = false
    return
  }

  baseUrl.value = saved.baseUrl
  email.value = saved.email
  token.value = ''
  jql.value = saved.jql
  emit('saved', saved)

  try {
    const result = await window.api.integrations.testJira()
    status.value = result.ok
      ? { tone: 'ok', text: `连接成功，当前账号：${result.displayName}` }
      : { tone: 'error', text: `配置已保存，但连接测试失败：${result.error}` }

    // 连接成功时自动弹出悬浮小窗；用户关闭过则不再强行弹出，清除配置后重新连接视为首次
    if (result.ok) {
      try {
        await window.api.jiraWindow.openOnConnect()
      } catch (err) {
        console.error('[jira] 自动打开悬浮小窗失败', err)
      }
    }
  } catch (err) {
    status.value = {
      tone: 'error',
      text: `配置已保存，但连接测试失败：${friendlyError(err, '未知错误')}`
    }
  } finally {
    saving.value = false
  }
}

async function clear(): Promise<void> {
  if (clearing.value || saving.value) return
  clearing.value = true
  status.value = null
  try {
    await window.api.integrations.clearJira()
    baseUrl.value = ''
    email.value = ''
    token.value = ''
    jql.value = ''
    emit('cleared')
    status.value = { tone: 'muted', text: '已清除 Jira 配置，本机保存的 token 已删除' }
  } catch (err) {
    status.value = { tone: 'error', text: friendlyError(err, '清除 Jira 配置失败') }
  } finally {
    clearing.value = false
  }
}
</script>

<template>
  <div class="mt-2.5 rounded-xl border border-line p-3.5">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <span
          class="flex h-6 w-6 items-center justify-center rounded-lg bg-accent-soft text-accent"
        >
          <BaseIcon name="link" :size="13" />
        </span>
        <span class="text-[13px] font-medium">Atlassian Jira</span>
      </div>
      <span
        class="rounded-full px-2 py-0.5 text-[11px] font-medium"
        :class="
          config.configured
            ? 'bg-accent-soft text-accent'
            : 'bg-black/[0.05] text-faint dark:bg-white/[0.07]'
        "
      >
        {{ config.configured ? '已配置' : '未配置' }}
      </span>
    </div>

    <p class="mt-1.5 text-[11.5px] leading-relaxed text-faint">
      连接后将列出分配给你的未完成任务，点击条目会在系统浏览器中打开 Jira。
    </p>

    <form class="mt-3.5 flex flex-col gap-3" @submit.prevent="save">
      <div>
        <label for="jira-base-url" class="text-[12px] font-medium text-subtle">站点地址</label>
        <input
          id="jira-base-url"
          v-model="baseUrl"
          type="text"
          spellcheck="false"
          autocomplete="off"
          placeholder="https://your-site.atlassian.net"
          class="text-input mt-1"
          :disabled="saving"
        />
      </div>

      <div>
        <label for="jira-email" class="text-[12px] font-medium text-subtle">邮箱</label>
        <input
          id="jira-email"
          v-model="email"
          type="email"
          spellcheck="false"
          autocomplete="off"
          placeholder="you@example.com"
          class="text-input mt-1"
          :disabled="saving"
        />
      </div>

      <div>
        <div class="flex items-baseline justify-between gap-2">
          <label for="jira-token" class="text-[12px] font-medium text-subtle">API Token</label>
          <span v-if="config.hasToken" class="text-[11px] text-faint">已保存，留空保持不变</span>
        </div>
        <input
          id="jira-token"
          v-model="token"
          type="password"
          spellcheck="false"
          autocomplete="new-password"
          :placeholder="config.hasToken ? '••••••••（留空表示不修改）' : '粘贴 Atlassian API Token'"
          class="text-input mt-1"
          :disabled="saving"
        />
      </div>

      <div>
        <label for="jira-jql" class="text-[12px] font-medium text-subtle">
          JQL 筛选条件（可选）
        </label>
        <textarea
          id="jira-jql"
          v-model="jql"
          rows="2"
          spellcheck="false"
          :placeholder="DEFAULT_JIRA_JQL"
          class="text-input mt-1 resize-y font-mono text-[12px] leading-relaxed"
          :disabled="saving"
        ></textarea>
        <p class="mt-1 text-[11px] leading-relaxed text-faint">
          留空使用默认条件：分配给我且未完成。可按需修改为任意 Jira JQL。
        </p>
      </div>

      <div class="flex items-center gap-2">
        <button
          type="submit"
          class="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-[13px] font-medium text-white shadow-sm transition-all hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="saving"
        >
          <BaseIcon v-if="!saving" name="check" :size="14" :stroke-width="2.2" />
          <span>{{ saving ? '保存并测试中…' : '保存并测试' }}</span>
        </button>

        <button
          v-if="config.configured"
          type="button"
          class="flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-danger transition-colors hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="clearing || saving"
          @click="clear"
        >
          <BaseIcon name="trash" :size="14" />
          <span>{{ clearing ? '清除中…' : '清除配置' }}</span>
        </button>
      </div>

      <p
        v-if="status"
        class="rounded-lg px-2.5 py-2 text-[11.5px] leading-relaxed"
        :class="
          status.tone === 'ok'
            ? 'bg-[#4d9a64]/10 text-[#3f8a55] dark:text-[#8cc397]'
            : status.tone === 'error'
              ? 'bg-danger/10 text-danger'
              : 'bg-black/[0.04] text-subtle dark:bg-white/[0.05]'
        "
        role="status"
      >
        {{ status.text }}
      </p>
    </form>

    <p class="mt-3 border-t border-line pt-2.5 text-[11px] leading-relaxed text-faint">
      配置仅保存在本机 userData/integrations.json，不会写入代码仓库。API Token
      以明文保存，文件权限设为仅当前用户可读写；建议使用仅限 Jira
      的专用 token，可随时在此清除。
    </p>
  </div>
</template>
