<!-- SPDX-License-Identifier: MIT -->
<script setup>
import { useI18n } from "vue-i18n";
import Icon from "./Icon.vue";
import { openHelp } from "../services/help.js";

const { t } = useI18n();
</script>

<template>
  <q-item tag="button" type="button" clickable dense class="navlink" data-panel-toggle @click="openHelp('getting-started')">
    <q-item-section avatar class="navlink__icon"><Icon name="Help" :size="17" /></q-item-section>
    <q-item-section>{{ t("kit.nav.help") }}</q-item-section>
  </q-item>
</template>
