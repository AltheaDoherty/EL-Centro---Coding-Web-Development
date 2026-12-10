fruits = ['orange', 'apple', 'pear', 'banana', 'kiwi', 'apple', 'banana']
print(fruits.count('apple'))
print(fruits.count('tangerine'))
print(fruits.count('kiwi'))

fruits.index('banana')
fruits.index('banana', 4)  # Find next banana starting at position 4

fruits.append('grape')
print(fruits)

fruits.pop()
print(fruits)

fruits.insert(2, 'strawberry')
fruits.remove('apple')
fruits.remove('banana')
print(fruits)

fruits.sort()
fruits.sort(reverse=True)
print(fruits)
fruits.reverse()
print(fruits)

fruits2 = fruits.copy() #return with a variable
print(fruits2.count('strawberry'))
print(fruits2)