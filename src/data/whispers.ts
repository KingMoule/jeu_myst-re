import type { Personality } from './names';

/**
 * Whisper replies. Picked from the adventurer's personality, what they are doing right now and
 * what the player wrote. Placeholders: {p} player name, {zone} where they are, {skill}/{lvl} their
 * best skill, {mat} something in their bags, {task} current activity, {deed} their latest deed.
 */
export const WHISPER_TOPIC: Record<'hi' | 'trade' | 'help' | 'thanks' | 'group' | 'rude', string[]> = {
  hi: ['hey {p}', 'oh hi {p}', 'hello there', 'o/ whats up', 'hey, need something?'],
  trade: ['got some {mat} if you want it, check my orders on the post', 'prices are weird today, wait a bit', 'I only sell on the post, saves us both the haggling', 'what are you paying? lol', 'I could part with some {mat}'],
  help: ['{skill} is what I know best, im {lvl} in it', 'honestly just keep at it, it adds up', 'eat before you pull, not after', 'sell the stuff you dont use, the post pays better than the vendor', 'the Contract Board in town is free gold if you have the mats'],
  thanks: ['np', 'anytime', 'np {p} :)', 'gl out there'],
  group: ['maybe later, kinda busy', 'sure if you come to {zone}', 'I solo mostly, sorry', 'ask me when the next rift opens'],
  rude: ['ok?', 'wow rude', 'blocked lol', 'cool story'],
};

/** Default replies by current activity. */
export const WHISPER_STATE: Record<string, string[]> = {
  offline: [],
  idle: ['just hanging out in town', 'sorting my bags, whats up', 'deciding what to do next tbh', 'afk-ish, whats up'],
  gather: ['busy gathering in {zone}, one sec', 'cant talk much, nodes keep running out', 'chilling in {zone}, very zen'],
  fight: ['in a fight rn, sec', 'kinda busy in {zone}, brb', 'pulling mobs, talk later?', 'one sec, almost dead lol'],
  craft: ['at the station, crafting', 'crafting, dont make me lose count', 'working on my {skill}, sec'],
  trade: ['at the post, haggling', 'checking prices, what do you need?', 'busy flipping stuff lol'],
  rift: ['AT THE RIFT cant talk', 'rift!! later', 'boss fight, gimme a min'],
  return: ['walking back to town', 'on the road, whats up', 'heading home, bags full'],
};

/** Flavour by personality, sometimes used instead of the state line. */
export const WHISPER_PERSONA: Record<Personality, string[]> = {
  grinder: ['if you are not killing something you are wasting time', 'combat {lvl}, still not enough', 'cant stop, got a target number'],
  hunter: ['still hunting for that one drop', 'loot or it didnt happen', 'heard elites roam around {zone}, keep an eye out'],
  gatherer: ['the {zone} nodes are nice today', 'nothing beats a quiet gathering session', 'got bags full of {mat} lol'],
  crafter: ['need more mats, always need more mats', 'my {skill} is my pride and joy', 'if you need gear made, look on the post'],
  merchant: ['buy low sell high {p}', 'the post is where the real game is', 'everything has a price, even {mat}'],
  casual: ['just playing for fun really', 'I log on to chat and fish lol', 'no rush, no stress'],
};

/** When the latest deed is very recent, adventurers mention it. */
export const WHISPER_RECENT_DEED = ['did you see? {deed}', 'cant believe it. {deed}', 'cool timing, {deed}'];
export const WHISPER_JUST_DIED = ['just died, not in the mood', 'ugh, just got sent back to town', 'dont ask. I died.'];

/** Public lines about the player, only ever said after the player whispered this adventurer. */
export const WHISPER_GOSSIP = ['{p} just whispered me lol', 'anyone else getting whispers from {p}?', '{p} seems nice', 'shoutout to {p} for the chat', '{p} asked me for tips, im famous now'];
