import { ConverterFactory } from 'opencc-js/core'
import simplifiedChars from 'opencc-js/dict/TSCharacters'
import simplifiedPhrases from 'opencc-js/dict/TSPhrases'
import traditionalChars from 'opencc-js/dict/STCharacters'
import twVariants from 'opencc-js/dict/TWVariants'
import reverseVariants from 'opencc-js/dict/TWVariantsRev'

// Search suggestions use character variants, keeping the large prose dictionary out of the app.
export const simplified = ConverterFactory([reverseVariants], [simplifiedPhrases, simplifiedChars])
export const traditional = ConverterFactory([traditionalChars], [twVariants])
