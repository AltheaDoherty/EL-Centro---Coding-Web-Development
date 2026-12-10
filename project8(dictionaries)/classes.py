#keyword class
#name of class
class Student:
    pass # no instructions inside the class yet

#mold
class Student: #self is mandatory
    #init = method, self = oject creating/argument, name/program = attributes
    def __init__(self,name, program): #function of class
        self.name = name #attribute 1 (name = value of object, self.name = .....)
        self.program = program #attribute 2
        pass

#creating objects / jelly
student1 = Student("Jenna", "Coding")
student2 = Student("Charles", "Web Development")


print(student1.name)
print(student1.program)