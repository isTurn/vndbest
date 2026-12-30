<script setup>
import { IonPage, IonContent } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import InboxFeed from '@/components/InboxFeed.vue'
import { useWords } from '@/composables/useWords'
const w = useWords()
</script>
<template>
  <ion-page>
    <AppHeader mode="back" :title="w('消息中心','Inbox','お知らせ')" />
    <ion-content><main class="page-container pb-24"><InboxFeed /></main></ion-content>
  </ion-page>
</template>
