// What the phase card says. Edit freely: one string per line, keep the commas.
// Songs are "Title · Artist". The app shows one of each list per day, a new one tomorrow.

const comfortSongs = [
  "Rainy Days and Mondays · Carpenters",
  "Lost in Love · Air Supply",
  "Superstar · Carpenters",
  "Goodbye · Air Supply",
  "How Deep Is Your Love · Bee Gees",
  "Greatest Love of All · Whitney Houston",
  "Slipping Through My Fingers · ABBA",
];

const comfortDishes = [
  "Tinola night? Extra ginger.",
  "Monggo with malunggay, warm and filling.",
  "Adobong kangkong on hot rice.",
  "Sinigang na hipon, a sour soup for a sore day.",
  "Arroz caldo with lots of ginger and toasted garlic.",
  "Lugaw and a soft-boiled egg. The easy way.",
];

export const PHASES = {
  period: {
    label: "Period",
    songs: comfortSongs,
    dishes: comfortDishes,
    notes: [
      "Rest is allowed. I mean it, babes.",
      "I'll make the tea, you pick the movie.",
      "Hot water bottle's on me today.",
      "Go slow today. You don't owe anyone a thing.",
      "Proud of you, even on the couch days.",
    ],
  },
  follicular: {
    label: "Follicular",
    songs: [
      "Top of the World · Carpenters",
      "Complicated · Avril Lavigne",
      "Sk8er Boi · Avril Lavigne",
      "Dancing Queen · ABBA",
      "I Wanna Dance with Somebody · Whitney Houston",
      "Stayin' Alive · Bee Gees",
      "Girlfriend · Avril Lavigne",
    ],
    dishes: [
      "Pancit bihon, loaded with veggies.",
      "Ensaladang okra with tomato and bagoong.",
      "Grilled shrimp with calamansi.",
      "Fresh lumpia with peanut sauce.",
      "Kinilaw na isda, bright and sharp.",
      "Chicken inasal off the grill.",
    ],
    notes: [
      "Look at you, back in full voice.",
      "Kitchen's yours, I'll do the dishes.",
      "You light up the house, babes.",
      "Sing it loud. The neighbours love it.",
      "Big brain, big heart. Go get the day.",
    ],
  },
  ovulation: {
    label: "Ovulation",
    songs: [
      "Making Love Out of Nothing at All · Air Supply",
      "All Out of Love · Air Supply",
      "I'm with You · Avril Lavigne",
      "I Will Always Love You · Whitney Houston",
      "The Winner Takes It All · ABBA",
      "Even the Nights Are Better · Air Supply",
      "We've Only Just Begun · Carpenters",
    ],
    dishes: [
      "Pancit canton, a big batch to share.",
      "Garlic butter shrimp, hands on.",
      "Chicken adobo, the classic.",
      "Sisig with an egg on top.",
      "Gambas with extra garlic.",
      "A tray of lumpiang shanghai.",
    ],
    notes: [
      "Belt it out. I'm listening.",
      "You're glowing and you know it.",
      "Smartest woman in any room, babes.",
      "Cook something fun. I'll be the taste tester.",
    ],
  },
  luteal: {
    label: "Luteal",
    songs: [
      "Yesterday Once More · Carpenters",
      "(They Long to Be) Close to You · Carpenters",
      "When You're Gone · Avril Lavigne",
      "Every Woman in the World · Air Supply",
      "Chiquitita · ABBA",
      "Too Much Heaven · Bee Gees",
      "Keep Holding On · Avril Lavigne",
    ],
    dishes: [
      "Ginataang kalabasa with hipon.",
      "Pinakbet with plenty of okra.",
      "Champorado for the chocolate craving.",
      "Ginataang tilapia, creamy and slow.",
      "Adobong sitaw with pork.",
      "Turon with a scoop of ice cream.",
    ],
    notes: [
      "Easy days are fine days.",
      "Cranky or not, I still adore you.",
      "Chocolate is a reasonable plan.",
      "Ask me for anything this week, babes.",
      "You're doing better than you think.",
    ],
  },
  late: {
    label: "Running late",
    songs: comfortSongs,
    dishes: comfortDishes,
    notes: [
      "Bodies run late sometimes. Breathe, babes.",
      "No rush, no worries. I'm here.",
      "Late is just late. Rest and look after you.",
      "Whatever today feels like, I've got you.",
    ],
  },
};
