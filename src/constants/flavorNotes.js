/**
 * Tasting notes to suggest for words in a flavor name. Each line is the words to
 * look for (split by "|", singular, lowercase, no accents or apostrophes) and the
 * notes they bring, most telling first. Plurals are matched automatically.
 *
 * A longer phrase always wins over a shorter one inside it, so "peanut butter"
 * isn't also read as "butter", and the order of the lines doesn't matter.
 */
export const FLAVOR_NOTES = [
  // Chocolate
  ['chocolate|choc|cocoa|cacao|chocolatey', ['Fudgy', 'Rich', 'Cocoa', 'Bittersweet']],
  ['dark chocolate|bittersweet chocolate', ['Bittersweet', 'Cocoa', 'Rich', 'Fudgy']],
  ['milk chocolate', ['Milky', 'Cocoa', 'Rich', 'Fudgy']],
  ['white chocolate', ['Milky', 'Buttery', 'Vanilla', 'Rich']],
  ['mexican chocolate', ['Cinnamon', 'Cocoa', 'Spicy', 'Rich']],
  ['fudge|brownie|ganache|truffle|mud pie|half baked', ['Fudgy', 'Rich', 'Chewy', 'Cocoa']],
  ['chocolate chip|choc chip|chip|chunk|stracciatella|straciatella|freckle|flake', ['Chocolatey', 'Crunchy Mix-ins', 'Milky']],
  ['rocky road', ['Marshmallowy', 'Nutty', 'Fudgy', 'Crunchy Mix-ins']],
  ['moose track', ['Fudgy', 'Peanut Buttery', 'Vanilla', 'Crunchy Mix-ins']],
  ['smore', ['Marshmallowy', 'Smoky', 'Graham Cracker', 'Fudgy']],
  ['nutella|gianduja|gianduia|bacio', ['Hazelnutty', 'Cocoa', 'Rich', 'Nutty']],

  // Nuts and seeds
  ['peanut butter|pb', ['Peanut Buttery', 'Salty-Sweet', 'Nutty', 'Rich']],
  ['peanut butter cup|reese', ['Peanut Buttery', 'Chocolatey', 'Salty-Sweet', 'Crunchy Mix-ins']],
  ['peanut', ['Nutty', 'Salty-Sweet', 'Roasty', 'Crunchy Mix-ins']],
  ['butter pecan', ['Buttery', 'Nutty', 'Salty-Sweet', 'Crunchy Mix-ins']],
  ['pistachio', ['Nutty', 'Roasty', 'Earthy', 'Buttery']],
  ['hazelnut|nocciola', ['Hazelnutty', 'Roasty', 'Nutty', 'Buttery']],
  ['almond|marzipan|amaretto|amaretti', ['Almondy', 'Nutty', 'Roasty', 'Sweet']],
  ['praline', ['Caramelly', 'Nutty', 'Buttery', 'Crunchy Mix-ins']],
  ['nut|nutty|pecan|walnut|cashew|macadamia', ['Nutty', 'Roasty', 'Buttery', 'Crunchy Mix-ins']],
  ['sesame|tahini|halva|halvah', ['Nutty', 'Roasty', 'Earthy', 'Savory']],

  // Vanilla, caramel and other sweet flavors
  ['vanilla|french vanilla|vanilla bean', ['Vanilla', 'Milky', 'Smooth', 'Classic']],
  ['sweet cream|fior di latte|milk', ['Milky', 'Smooth', 'Light', 'Classic']],
  ['caramel|butterscotch|dulce de leche|cajeta', ['Caramelly', 'Buttery', 'Rich', 'Gooey']],
  ['salted caramel|sea salt caramel', ['Salty-Sweet', 'Caramelly', 'Buttery', 'Gooey']],
  ['toffee|heath|brittle|skor|english toffee', ['Toffee', 'Buttery', 'Crunchy Mix-ins', 'Salty-Sweet']],
  ['honeycomb', ['Honeyed', 'Toffee', 'Crunchy Mix-ins', 'Buttery']],
  ['honey', ['Honeyed', 'Floral', 'Smooth', 'Sweet']],
  ['creme brulee|flan|custard|egg custard', ['Caramelly', 'Eggy', 'Vanilla', 'Rich']],
  ['maple', ['Maple', 'Caramelly', 'Warm', 'Sweet']],
  ['brown butter|browned butter', ['Buttery', 'Nutty', 'Caramelly', 'Rich']],
  ['brown sugar|muscovado', ['Caramelly', 'Warm', 'Chewy', 'Sweet']],
  ['marshmallow|fluff', ['Marshmallowy', 'Sweet', 'Airy', 'Gooey']],
  ['cotton candy|bubblegum|bubble gum', ['Candy-Like', 'Sweet', 'Nostalgic', 'Playful']],
  ['salted|salt|sea salt|pretzel', ['Salty-Sweet', 'Crunchy Mix-ins', 'Savory']],

  // Cookies, cakes and pies
  ['cookies and cream|cookies n cream|cookie and cream|cookie n cream|oreo', ['Cookie Crumbs', 'Crunchy Mix-ins', 'Milky', 'Chocolatey']],
  ['cookie dough', ['Doughy', 'Chewy', 'Brown Sugary', 'Chocolatey']],
  ['cookie|biscuit|shortbread|biscoff|speculoos|graham|graham cracker', ['Cookie Crumbs', 'Buttery', 'Crunchy Mix-ins', 'Brown Sugary']],
  ['cake|birthday cake|cake batter|cupcake|funfetti', ['Cakey', 'Vanilla', 'Buttery', 'Sweet']],
  ['red velvet', ['Cakey', 'Tangy', 'Cocoa', 'Rich']],
  ['cheesecake|cream cheese|mascarpone', ['Tangy', 'Cheesecakey', 'Rich', 'Graham Cracker']],
  ['tiramisu', ['Roasty', 'Boozy', 'Cocoa', 'Rich']],
  ['pie|cobbler|crumble|streusel|crisp', ['Pie Crust', 'Buttery', 'Warm', 'Crunchy Mix-ins']],
  ['donut|doughnut|waffle|pancake|french toast|churro', ['Doughy', 'Cinnamon', 'Buttery', 'Warm']],
  ['crunch|crunchy|rubble|cereal|granola|sprinkle', ['Crunchy Mix-ins', 'Toasty', 'Sweet']],

  // Fruit
  ['strawberry|raspberry|blackberry|blueberry|berry|boysenberry|marionberry|huckleberry|cranberry|acai', ['Fruity', 'Bright', 'Jammy', 'Tart']],
  ['cherry|amarena|black cherry', ['Fruity', 'Tart', 'Jammy', 'Bright']],
  ['lemon|lime|key lime|yuzu|citrus|grapefruit|lemonade', ['Citrusy', 'Tart', 'Refreshing', 'Bright']],
  ['orange|blood orange|tangerine|clementine|mandarin', ['Citrusy', 'Bright', 'Zesty', 'Refreshing']],
  ['creamsicle|orange creamsicle|dreamsicle', ['Citrusy', 'Vanilla', 'Nostalgic', 'Bright']],
  ['mango|passion fruit|passionfruit|pineapple|guava|papaya|lychee|dragon fruit|tropical|maracuya', ['Tropical', 'Fruity', 'Bright', 'Juicy']],
  ['coconut|pina colada', ['Coconutty', 'Tropical', 'Nutty', 'Smooth']],
  ['banana|banana split|banana pudding|chunky monkey', ['Banana', 'Fruity', 'Sweet', 'Smooth']],
  ['peach|apricot|nectarine|plum|pear|melon|watermelon|cantaloupe|honeydew|grape|kiwi', ['Fruity', 'Juicy', 'Refreshing', 'Bright']],
  ['apple|apple pie|apple cider', ['Fruity', 'Cinnamon', 'Tart', 'Warm']],
  ['fig|date|raisin', ['Jammy', 'Honeyed', 'Chewy', 'Fruity']],
  ['pomegranate|rhubarb|hibiscus|currant|sour', ['Tart', 'Bright', 'Fruity', 'Refreshing']],
  ['fruit|sherbet|sorbet', ['Fruity', 'Refreshing', 'Bright', 'Icy']],

  // Coffee, tea and drinks
  ['coffee|espresso|mocha|latte|cappuccino|cold brew|affogato|java', ['Roasty', 'Bittersweet', 'Rich', 'Smooth']],
  ['matcha|green tea|hojicha', ['Earthy', 'Grassy', 'Bittersweet', 'Smooth']],
  ['earl grey|black tea|tea|milk tea|thai tea', ['Floral', 'Tea-Like', 'Milky', 'Smooth']],
  ['chai|masala chai', ['Spiced', 'Warm', 'Tea-Like', 'Cinnamon']],
  ['rum|rum raisin|bourbon|whiskey|whisky|brandy|baileys|irish cream|beer|stout|wine|eggnog', ['Boozy', 'Warm', 'Rich', 'Caramelly']],
  ['root beer|cola', ['Spiced', 'Vanilla', 'Nostalgic', 'Refreshing']],
  ['malt|malted|horlicks', ['Malty', 'Milky', 'Toasty', 'Nostalgic']],
  ['yogurt|yoghurt|buttermilk|creme fraiche|sour cream', ['Tangy', 'Milky', 'Light', 'Refreshing']],

  // Mint, flowers and spices
  ['mint|peppermint|spearmint|minty|grasshopper', ['Minty', 'Cooling', 'Refreshing', 'Herbal']],
  ['lavender|rose|elderflower|jasmine|violet|orange blossom|honeysuckle', ['Floral', 'Herbal', 'Light', 'Sweet']],
  ['basil|rosemary|thyme|sage', ['Herbal', 'Fresh', 'Earthy', 'Savory']],
  ['cinnamon|snickerdoodle|horchata|cinnamon roll', ['Cinnamon', 'Warm', 'Spiced', 'Sweet']],
  ['pumpkin|gingerbread|nutmeg|spice|spiced', ['Spiced', 'Warm', 'Cinnamon', 'Cozy']],
  ['ginger|cardamom|saffron|kulfi', ['Spiced', 'Floral', 'Warm', 'Bright']],
  ['chili|chile|chilli|jalapeno|cayenne|habanero|hot honey|spicy', ['Spicy', 'Warm', 'Bold', 'Sweet']],

  // More savory or earthy
  ['ube|taro|red bean|adzuki|pandan|sweet potato', ['Earthy', 'Nutty', 'Vanilla', 'Sweet']],
  ['corn|sweet corn|elote', ['Sweet Corn', 'Milky', 'Buttery', 'Savory']],
  ['olive oil|miso|goat cheese|blue cheese|cheese|avocado|bacon', ['Savory', 'Salty-Sweet', 'Rich', 'Buttery']],
]
